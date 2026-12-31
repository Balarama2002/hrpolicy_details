import express from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import mysql from 'mysql2/promise';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import dotenv from 'dotenv';
import nodemailer from 'nodemailer';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.set('trust proxy', 1);
const PORT = process.env.PORT || 3000;
const COMPANY_DOMAIN = process.env.COMPANY_DOMAIN || '@techygeekhub.com';
const N8N_EMAIL_SERVICE_URL = process.env.N8N_EMAIL_SERVICE_WEBHOOK_URL || 'https://n8n.srv1901759.hstgr.cloud/webhook/email-service';
const IS_PRODUCTION = process.env.NODE_ENV === 'production';
const SESSION_SECRET = process.env.AUTH_SECRET || process.env.SESSION_SECRET || (
  IS_PRODUCTION
    ? (() => { throw new Error('AUTH_SECRET or SESSION_SECRET environment variable is required in production'); })()
    : (() => {
        console.warn('[Security Warning] AUTH_SECRET/SESSION_SECRET not set; using ephemeral dev secret.');
        return crypto.randomBytes(32).toString('hex');
      })()
);
const SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const userCreatedWebhookCooldown = new Map();

function normalizeRole(value) {
  const clean = String(value || '').trim().toLowerCase();
  if (clean === 'admin') return 'admin';
  if (clean === 'hr') return 'hr';
  if (clean === 'sales_marketing' || clean === 'sales & marketing' || clean === 'sales and marketing') {
    return 'sales_marketing';
  }
  return 'technical';
}

function signSessionToken(user) {
  const payloadObj = {
    id: String(user.id),
    email: String(user.email || '').toLowerCase(),
    role: normalizeRole(user.role),
    iat: Date.now(),
    exp: Date.now() + SESSION_TTL_MS,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payloadObj)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payloadB64).digest('base64url');
  return `${payloadB64}.${sig}`;
}

function verifySessionToken(req) {
  const authHeader = String(req.headers?.authorization || '');
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const token = bearer || String(req.headers?.['x-auth-token'] || '');
  if (!token || !token.includes('.')) return null;

  const [payloadB64, sig] = token.split('.');
  if (!payloadB64 || !sig) return null;

  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(payloadB64).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    if (!parsed || !parsed.email || (parsed.exp && Date.now() > parsed.exp)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

const AUTH_RATE_WINDOW_MS = 15 * 60 * 1000;
const AUTH_RATE_MAX_ATTEMPTS = 10;
const authAttemptTracker = new Map();

function checkAuthRateLimit(key) {
  const now = Date.now();
  const entry = authAttemptTracker.get(key);
  if (!entry || now > entry.resetAt) {
    authAttemptTracker.set(key, { count: 1, resetAt: now + AUTH_RATE_WINDOW_MS });
    return { allowed: true };
  }
  entry.count += 1;
  if (entry.count > AUTH_RATE_MAX_ATTEMPTS) {
    return { allowed: false, retryAfterSec: Math.ceil((entry.resetAt - now) / 1000) };
  }
  return { allowed: true };
}

function getCookieValue(req, name) {
  const raw = String(req.headers?.cookie || '');
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    if (part.slice(0, idx).trim() === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return '';
}

async function requireActiveSession(req, res) {
  const session = verifySessionToken(req);
  if (!session) {
    res.status(401).json({ success: false, error: 'Authentication required. Please sign in.' });
    return null;
  }
  try {
    const [rows] = await pool.execute(
      'SELECT id, email, full_name, department, role, is_active, password_hash, must_reset_password FROM user_information WHERE LOWER(email) = ? LIMIT 1',
      [String(session.email || '').toLowerCase()]
    );
    const dbUser = rows[0];
    if (!dbUser || dbUser.is_active === 0) {
      res.status(401).json({ success: false, error: 'Account is disabled or no longer exists.' });
      return null;
    }
    return dbUser;
  } catch (err) {
    res.status(500).json({ success: false, error: 'Failed to verify user session.' });
    return null;
  }
}

async function requireAdmin(req, res) {
  const dbUser = await requireActiveSession(req, res);
  if (!dbUser) return null;
  if (normalizeRole(dbUser.role) !== 'admin') {
    res.status(403).json({ success: false, error: 'Forbidden: Administrator privileges required.' });
    return null;
  }
  return dbUser;
}

/**
 * Dispatches user lifecycle & email events to the unified n8n email-service webhook.
 */
async function dispatchN8nEmailServiceWebhook(actionName, payload = {}) {
  const url = `${N8N_EMAIL_SERVICE_URL}?action=${encodeURIComponent(actionName)}&type=${encodeURIComponent(actionName)}`;
  const body = {
    action: actionName,
    type: actionName,
    timestamp: new Date().toISOString(),
    ...payload,
  };
  try {
    const headers = { 'Content-Type': 'application/json' };
    const basicAuth = getN8nWebhookBasicAuthHeader();
    if (basicAuth) {
      headers.Authorization = basicAuth;
    }
    const response = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    });
    console.log(`[n8n Webhook] email-service (${actionName}) dispatched: HTTP ${response.status}`);
    return { ok: response.ok, status: response.status };
  } catch (err) {
    console.warn(`[n8n Webhook] email-service (${actionName}) dispatch warning:`, err.message);
    return { ok: false, status: 0, error: err.message };
  }
}

// Configure Email Transporter for sending temporary passwords
const mailTransporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST || 'smtp.hostinger.com',
  port: parseInt(process.env.SMTP_PORT || '465', 10),
  secure: (process.env.SMTP_SECURE === 'true' || parseInt(process.env.SMTP_PORT || '465', 10) === 465),
  auth: {
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
  },
});

async function sendTemporaryPasswordEmail(toEmail, tempPassword) {
  const mailOptions = {
    from: process.env.SMTP_FROM || `"TGH IT Security" <${process.env.SMTP_USER || 'no-reply@techygeekhub.com'}>`,
    to: toEmail,
    subject: 'TGH HR Agent Analytics: Your Temporary Password',
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px; background-color: #ffffff;">
        <div style="text-align: center; margin-bottom: 20px;">
          <h2 style="color: #1e293b; margin: 0;">TechyGeekHub HR Agent Analytics</h2>
          <p style="color: #64748b; font-size: 14px; margin-top: 4px;">Self-Service Password Recovery</p>
        </div>
        <p style="color: #334155; font-size: 14px; line-height: 1.6;">Hello,</p>
        <p style="color: #334155; font-size: 14px; line-height: 1.6;">
          A temporary password was requested for your corporate account (<strong>${toEmail}</strong>).
        </p>
        <p style="color: #334155; font-size: 14px; line-height: 1.6;">
          Please use the following one-time temporary password to sign in:
        </p>
        <div style="background-color: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 16px; text-align: center; margin: 24px 0;">
          <span style="font-family: monospace; font-size: 22px; font-weight: bold; letter-spacing: 2px; color: #2563eb;">
            ${tempPassword}
          </span>
        </div>
        <p style="color: #d97706; font-size: 12px; line-height: 1.5;">
          ⚠️ <strong>Security Notice:</strong> Upon signing in with this temporary password, you will be required to set your own permanent password immediately.
        </p>
        <p style="color: #64748b; font-size: 12px; margin-top: 24px; border-top: 1px solid #f1f5f9; padding-top: 12px;">
          If you did not request this temporary password, please notify your IT department immediately.
        </p>
      </div>
    `,
  };

  if (!process.env.SMTP_USER || !process.env.SMTP_PASS) {
    console.log(`\n============================================================`);
    console.log(`[SMTP NOTICE] (Set SMTP_USER & SMTP_PASS in .env to send via live SMTP)`);
    console.log(`[EMAIL DISPATCHED TO]: ${toEmail}`);
    console.log(`[TEMPORARY PASSWORD]: ${tempPassword}`);
    console.log(`============================================================\n`);
    return { simulated: true };
  }

  try {
    return await mailTransporter.sendMail(mailOptions);
  } catch (err) {
    console.error('[SMTP Error] Failed to send email via SMTP:', err.message);
    throw err;
  }
}

// Middleware — restrict CORS to configured production origins (or localhost in dev)
const allowedOrigins = new Set(
  String(process.env.CORS_ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
);
if (process.env.DOMAIN_NAME) {
  allowedOrigins.add(`https://${process.env.DOMAIN_NAME.trim()}`);
  allowedOrigins.add(`http://${process.env.DOMAIN_NAME.trim()}`);
}
if (!IS_PRODUCTION) {
  allowedOrigins.add('http://localhost:5173');
  allowedOrigins.add('http://127.0.0.1:5173');
  allowedOrigins.add('http://localhost:3000');
  allowedOrigins.add('http://127.0.0.1:3000');
}

app.use(cors((req, callback) => {
  const origin = req.headers.origin;
  const host = req.headers.host;
  const isSameHost = origin && host && (origin === `https://${host}` || origin === `http://${host}`);
  if (!origin || isSameHost || allowedOrigins.has(origin)) {
    return callback(null, { origin: true, credentials: true });
  }
  return callback(new Error(`Origin ${origin} not allowed by CORS`));
}));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// MySQL Configuration
if (IS_PRODUCTION && !process.env.DB_PASSWORD) {
  throw new Error('DB_PASSWORD environment variable is required in production');
}
const dbConfig = {
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '3306', 10),
  user: process.env.DB_USER || 'tgh_user',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'hr_analytics',
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
};

let pool = null;

// Connect to MySQL with retry logic for container bootup
async function initDatabase() {
  const maxRetries = 15;
  const retryIntervalMs = 3000;

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      console.log(`[DB] Attempting connection to MySQL at ${dbConfig.host}:${dbConfig.port} (Attempt ${attempt}/${maxRetries})...`);
      pool = mysql.createPool(dbConfig);
      
      // Test ping
      const connection = await pool.getConnection();
      console.log('[DB] Connected to MySQL successfully!');

      // Ensure `user_information` table exists
      await connection.query(`
        CREATE TABLE IF NOT EXISTS \`user_information\` (
          \`id\` INT AUTO_INCREMENT PRIMARY KEY,
          \`email\` VARCHAR(255) NOT NULL UNIQUE,
          \`full_name\` VARCHAR(255) NOT NULL,
          \`department\` VARCHAR(100) DEFAULT 'Human Resources (HR)',
          \`password_hash\` VARCHAR(255) NOT NULL,
          \`role\` VARCHAR(50) DEFAULT 'employee',
          \`is_active\` TINYINT(1) DEFAULT 1,
          \`must_reset_password\` TINYINT(1) DEFAULT 0,
          \`created_at\` DATETIME DEFAULT CURRENT_TIMESTAMP,
          \`updated_at\` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          \`last_login\` DATETIME NULL,
          INDEX \`idx_email\` (\`email\`),
          INDEX \`idx_department\` (\`department\`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
      `);

      // Migration: Add must_reset_password, otp_code, otp_expires_at columns if missing
      try {
        await connection.query('ALTER TABLE `user_information` ADD COLUMN `must_reset_password` TINYINT(1) DEFAULT 0');
      } catch (e) {}
      try {
        await connection.query('ALTER TABLE `user_information` ADD COLUMN `otp_code` VARCHAR(10) NULL');
      } catch (e) {}
      try {
        await connection.query('ALTER TABLE `user_information` ADD COLUMN `otp_expires_at` DATETIME NULL');
      } catch (e) {}

      console.log('[DB] Table `user_information` verified and ready.');

      // Ensure `quota_settings` table exists automatically
      await connection.query(`
        CREATE TABLE IF NOT EXISTS \`quota_settings\` (
          \`id\` INT PRIMARY KEY DEFAULT 1,
          \`daily_message_limit\` INT DEFAULT 5,
          \`daily_token_limit\` INT DEFAULT 25000,
          \`alert_interval_hours\` INT DEFAULT 6,
          \`teams_webhook_url\` VARCHAR(500) DEFAULT 'https://n8n.srv1901759.hstgr.cloud/webhook/tgh-software-solutions-quota-alert',
          \`resets_json\` TEXT NULL,
          \`global_reset_at\` VARCHAR(50) NULL,
          \`updated_at\` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
      `);

      await connection.query(`
        INSERT INTO \`quota_settings\` (\`id\`, \`daily_message_limit\`, \`daily_token_limit\`, \`alert_interval_hours\`, \`teams_webhook_url\`, \`resets_json\`)
        VALUES (1, 5, 25000, 6, 'https://n8n.srv1901759.hstgr.cloud/webhook/tgh-software-solutions-quota-alert', '{}')
        ON DUPLICATE KEY UPDATE \`daily_message_limit\` = VALUES(\`daily_message_limit\`);
      `);
      try {
        await connection.query(`
          UPDATE \`quota_settings\`
          SET \`teams_webhook_url\` = 'https://n8n.srv1901759.hstgr.cloud/webhook/tgh-software-solutions-quota-alert'
          WHERE \`id\` = 1 AND (\`teams_webhook_url\` IS NULL OR \`teams_webhook_url\` = '' OR \`teams_webhook_url\` LIKE '%/webhook/quota-alert%' OR \`teams_webhook_url\` LIKE '%/webhook-test/quota-alert%')
        `);
      } catch (e) {}
      try {
        await connection.query('ALTER TABLE `quota_settings` ADD COLUMN `alerts_sent_json` LONGTEXT NULL');
      } catch (e) {}
      console.log('[DB] Table `quota_settings` verified and ready.');

      // Ensure `employee_daily_usage` table exists for direct MySQL-backed usage & quota tracking
      await connection.query(`
        CREATE TABLE IF NOT EXISTS \`employee_daily_usage\` (
          \`id\` INT AUTO_INCREMENT PRIMARY KEY,
          \`usage_date\` VARCHAR(10) NOT NULL,
          \`email\` VARCHAR(255) NOT NULL,
          \`employee_name\` VARCHAR(255) NULL,
          \`queries_used\` INT NOT NULL DEFAULT 0,
          \`tokens_used\` INT NOT NULL DEFAULT 0,
          \`updated_at\` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          UNIQUE KEY \`uniq_date_email\` (\`usage_date\`, \`email\`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
      `);
      console.log('[DB] Table `employee_daily_usage` verified and ready.');

      // Optional initial admin provisioning via environment variables only (never hardcoded)
      const [countRows] = await connection.query('SELECT COUNT(*) as total FROM user_information');
      const initialAdminEmail = String(process.env.INITIAL_ADMIN_EMAIL || '').trim().toLowerCase();
      const initialAdminPassword = String(process.env.INITIAL_ADMIN_PASSWORD || '');
      if (countRows[0].total === 0 && initialAdminEmail) {
        const seedSecret = initialAdminPassword || crypto.randomBytes(32).toString('hex');
        const seedHash = await bcrypt.hash(seedSecret, 10);
        const mustReset = initialAdminPassword ? 1 : 0;
        await connection.execute(
          'INSERT INTO user_information (email, full_name, department, password_hash, role, must_reset_password) VALUES (?, ?, ?, ?, ?, ?)',
          [initialAdminEmail, 'HR Administrator', 'Human Resources (HR)', seedHash, 'admin', mustReset]
        );
        console.log(`[DB] Provisioned initial admin account from INITIAL_ADMIN_EMAIL: ${initialAdminEmail}`);
      }

      connection.release();
      return;
    } catch (err) {
      console.warn(`[DB] MySQL not ready yet: ${err.message}. Retrying in ${retryIntervalMs / 1000}s...`);
      await new Promise((res) => setTimeout(res, retryIntervalMs));
    }
  }
  console.error('[DB] Could not establish connection to MySQL after multiple attempts.');
}

// Validation Helper
function isValidCompanyEmail(email) {
  if (!email || typeof email !== 'string') return false;
  return email.trim().toLowerCase().endsWith(COMPANY_DOMAIN);
}

// -----------------------------------------------------------------------------
// HEALTH & DIAGNOSTIC ENDPOINTS
// -----------------------------------------------------------------------------
const healthHandler = async (req, res) => {
  let dbConnected = false;
  let userCount = 0;

  try {
    if (pool) {
      const [rows] = await pool.query('SELECT COUNT(*) as total FROM user_information');
      dbConnected = true;
      userCount = rows[0]?.total || 0;
    }
  } catch (e) {
    dbConnected = false;
  }

  res.json({
    status: dbConnected ? 'ok' : 'degraded',
    container: 'tgh_hr_agent_ui',
    database_host: dbConfig.host,
    database_name: dbConfig.database,
    connected: dbConnected,
    table_exists: true,
    user_count: userCount,
    server_time: new Date().toISOString(),
    allowed_domain: COMPANY_DOMAIN,
    environment: process.env.NODE_ENV || 'production',
  });
};

app.get('/api/health', healthHandler);
app.get('/api/test.php', healthHandler); // Backwards compatibility for existing UI

// -----------------------------------------------------------------------------
// AUTHENTICATION CONTROLLER (Supports /api/auth and /api/auth.php)
// -----------------------------------------------------------------------------
const authHandler = async (req, res) => {
  try {
    const body = req.body || {};
    const query = req.query || {};
    const action = query.action || body.action;
    const email = (body.email || query.email || '').trim().toLowerCase();
    const password = body.password || '';

    if (!action) {
      return res.status(400).json({ success: false, error: 'Missing action parameter (signup, login, reset-password).' });
    }

    // Domain validation check (only check if email is provided, not for list-users)
    if (email && !isValidCompanyEmail(email)) {
      return res.status(403).json({
        success: false,
        error: `Access restricted: Only official company email addresses (${COMPANY_DOMAIN}) are allowed. Please use your corporate email ID.`,
      });
    }

    if (!pool) {
      return res.status(503).json({ success: false, error: 'Database service is initializing. Please retry in a few seconds.' });
    }

  // -------------------------------------------------------------
  // 1. EMAIL OTP & PASSWORD LOGIN RETIRED -> MICROSOFT ENTRA ID SSO ONLY
  // -------------------------------------------------------------
  if (
    action === 'send-otp' ||
    action === 'verify-otp' ||
    action === 'signup' ||
    action === 'login' ||
    action === 'forgot-password' ||
    action === 'reset-password' ||
    action === 'change-password'
  ) {
    return res.status(410).json({
      success: false,
      error: 'Email/password and OTP login have been retired. Please use "Sign in with Microsoft".',
    });
  }

  // -------------------------------------------------------------
  // 2B. VERIFY ACTIVE SESSION TOKEN
  // -------------------------------------------------------------
  if (action === 'verify-session') {
    const dbUser = await requireActiveSession(req, res);
    if (!dbUser) return;
    return res.json({
      success: true,
      user: {
        id: String(dbUser.id),
        email: dbUser.email,
        full_name: dbUser.full_name,
        department: dbUser.department,
        role: normalizeRole(dbUser.role),
        last_login: dbUser.last_login,
        must_reset_password: Boolean(dbUser.must_reset_password),
      },
    });
  }

  // Enforce Admin RBAC for all Admin Portal user-management actions
  const ADMIN_AUTH_ACTIONS = new Set([
    'list-users',
    'add-user',
    'bulk-add-users',
    'update-user-role',
    'update-user',
    'delete-user',
    'delete-all-users',
    'sync-users',
  ]);
  if (ADMIN_AUTH_ACTIONS.has(action)) {
    const adminUser = await requireAdmin(req, res);
    if (!adminUser) return;
  }

  // -------------------------------------------------------------
  // 3. ADMIN PORTAL: LIST USERS
  // -------------------------------------------------------------
  if (action === 'list-users') {
    try {
      const [rows] = await pool.query(
        'SELECT id, email, full_name, department, role, created_at, last_login FROM user_information ORDER BY id DESC'
      );
      return res.json({ success: true, users: rows });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  }

  // -------------------------------------------------------------
  // 4. ADMIN PORTAL: ADD USER
  // -------------------------------------------------------------
  if (action === 'add-user') {
    const fullName = (body.full_name || body.fullName || query.full_name || query.fullName || '').trim();
    const department = (body.department || query.department || 'Engineering & IT').trim();
    const role = normalizeRole(body.role || query.role);

    if (!email || !fullName) {
      return res.status(400).json({ success: false, error: 'Email and full name are required.' });
    }

    try {
      const [existing] = await pool.query('SELECT id FROM user_information WHERE email = ? LIMIT 1', [email]);
      if (existing.length > 0) {
        return res.status(409).json({ success: false, error: `User with email ${email} already exists.` });
      }

      const defaultHash = await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 10);
      const [result] = await pool.query(
        'INSERT INTO user_information (email, full_name, department, role, password_hash, created_at, updated_at) VALUES (?, ?, ?, ?, ?, NOW(), NOW())',
        [email, fullName, department, role, defaultHash]
      );

      const newUser = {
        id: String(result.insertId),
        email,
        full_name: fullName,
        department,
        role,
        created_at: new Date().toISOString(),
        last_login: null,
      };

      // Trigger unified n8n email-service webhook for account activation with 30s deduplication cooldown
      const cleanEmail = email.toLowerCase().trim();
      const now = Date.now();
      const lastSent = userCreatedWebhookCooldown.get(cleanEmail) || 0;

      if (now - lastSent > 30000) {
        userCreatedWebhookCooldown.set(cleanEmail, now);
        const usernamePrefix = cleanEmail.includes('@') ? cleanEmail.split('@')[0] : cleanEmail;
        dispatchN8nEmailServiceWebhook('account_activation', {
          event: 'ACCOUNT_ACTIVATION',
          username: cleanEmail,
          name: fullName,
          email: cleanEmail,
          full_name: fullName,
          user_name: usernamePrefix,
          username_prefix: usernamePrefix,
          department,
          role,
          created_at: new Date().toISOString(),
        });
      } else {
        console.log(`[Webhook Deduplication] Skipping duplicate trigger for ${cleanEmail} (sent ${Math.round((now - lastSent) / 1000)}s ago)`);
      }

      return res.json({ success: true, message: `User ${fullName} provisioned.`, user: newUser });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  }

  // -------------------------------------------------------------
  // 4B. ADMIN PORTAL: BULK ADD USERS (CSV IMPORT)
  // -------------------------------------------------------------
  if (action === 'bulk-add-users') {
    const rawUsers = Array.isArray(body.users) ? body.users : [];
    if (rawUsers.length === 0) {
      return res.status(400).json({ success: false, error: 'No user records provided for bulk import.' });
    }

    try {
      const [existingRows] = await pool.query('SELECT email FROM user_information');
      const existingEmailSet = new Set(
        existingRows.map((row) => String(row.email || '').trim().toLowerCase()).filter(Boolean)
      );
      const seenBatchEmails = new Set();

      const added = [];
      const skipped = [];
      const failed = [];
      const defaultHash = await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 10);

      for (let i = 0; i < rawUsers.length; i += 1) {
        const entry = rawUsers[i] || {};
        const fullName = String(entry.full_name || entry.fullName || entry.name || '').trim();
        let cleanEmail = String(entry.email || entry.corporate_email || '').trim().toLowerCase();
        if (cleanEmail && !cleanEmail.includes('@')) {
          cleanEmail = `${cleanEmail}${COMPANY_DOMAIN}`;
        }
        const department = String(entry.department || 'Engineering & IT').trim() || 'Engineering & IT';
        const rawRole = String(entry.role || 'technical').trim().toLowerCase();

        if (!fullName || !cleanEmail) {
          failed.push({ email: cleanEmail, full_name: fullName, error: 'Full name and email are required.' });
          continue;
        }

        if (!isValidCompanyEmail(cleanEmail)) {
          failed.push({ email: cleanEmail, full_name: fullName, error: `Only ${COMPANY_DOMAIN} emails are allowed.` });
          continue;
        }

        const normalizedInputRole =
          rawRole === 'sales & marketing' || rawRole === 'sales and marketing' ? 'sales_marketing' : rawRole;
        if (
          normalizedInputRole &&
          normalizedInputRole !== 'admin' &&
          normalizedInputRole !== 'hr' &&
          normalizedInputRole !== 'technical' &&
          normalizedInputRole !== 'sales_marketing'
        ) {
          failed.push({ email: cleanEmail, full_name: fullName, error: `Invalid role "${rawRole}".` });
          continue;
        }

        const role = normalizeRole(normalizedInputRole);

        if (existingEmailSet.has(cleanEmail) || seenBatchEmails.has(cleanEmail)) {
          skipped.push({ email: cleanEmail, full_name: fullName, reason: 'Already exists.' });
          continue;
        }

        seenBatchEmails.add(cleanEmail);

        try {
          const [result] = await pool.query(
            'INSERT INTO user_information (email, full_name, department, role, password_hash, created_at, updated_at) VALUES (?, ?, ?, ?, ?, NOW(), NOW())',
            [cleanEmail, fullName, department, role, defaultHash]
          );

          const createdUser = {
            id: String(result.insertId),
            email: cleanEmail,
            full_name: fullName,
            department,
            role,
            created_at: new Date().toISOString(),
            last_login: null,
          };

          added.push(createdUser);
          existingEmailSet.add(cleanEmail);

          const now = Date.now();
          const lastSent = userCreatedWebhookCooldown.get(cleanEmail) || 0;
          if (now - lastSent > 30000) {
            userCreatedWebhookCooldown.set(cleanEmail, now);
            const usernamePrefix = cleanEmail.includes('@') ? cleanEmail.split('@')[0] : cleanEmail;
            dispatchN8nEmailServiceWebhook('account_activation', {
              event: 'ACCOUNT_ACTIVATION',
              username: cleanEmail,
              name: fullName,
              email: cleanEmail,
              full_name: fullName,
              user_name: usernamePrefix,
              username_prefix: usernamePrefix,
              department,
              role,
              created_at: new Date().toISOString(),
            });
          }
        } catch (rowErr) {
          failed.push({ email: cleanEmail, full_name: fullName, error: rowErr.message });
        }
      }

      return res.json({
        success: true,
        added,
        skipped,
        failed,
        added_count: added.length,
        skipped_count: skipped.length,
        failed_count: failed.length,
        message: `Imported ${added.length} user(s)${skipped.length ? `, skipped ${skipped.length} duplicate(s)` : ''}${failed.length ? `, ${failed.length} failed` : ''}.`,
      });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  }

  // -------------------------------------------------------------
  // 5. ADMIN PORTAL: UPDATE USER ROLE
  // -------------------------------------------------------------
  if (action === 'update-user-role') {
    const role = normalizeRole(body.role || query.role);
    if (!email) {
      return res.status(400).json({ success: false, error: 'Email is required.' });
    }
    try {
      const [existing] = await pool.query(
        'SELECT full_name, department, role FROM user_information WHERE email = ? LIMIT 1',
        [email]
      );
      if (existing.length === 0) {
        return res.status(404).json({ success: false, error: 'User not found.' });
      }
      const userRecord = existing[0];
      await pool.query('UPDATE user_information SET role = ?, updated_at = NOW() WHERE email = ?', [role, email]);

      dispatchN8nEmailServiceWebhook('role_updated', {
        event: 'ROLE_UPDATED',
        username: email,
        email,
        name: userRecord.full_name,
        full_name: userRecord.full_name,
        department: userRecord.department || 'Engineering & IT',
        role,
        previous_role: userRecord.role || 'technical',
      });

      return res.json({ success: true, message: `Role updated to ${role}.` });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  }

  // -------------------------------------------------------------
  // 5B. ADMIN PORTAL: UPDATE USER DETAILS (NAME, DEPARTMENT, ROLE)
  // -------------------------------------------------------------
  if (action === 'update-user') {
    const fullName = (body.full_name || body.fullName || '').trim();
    const department = (body.department || 'Engineering & IT').trim() || 'Engineering & IT';
    const role = normalizeRole(body.role);

    if (!email || !fullName) {
      return res.status(400).json({ success: false, error: 'Email and full name are required.' });
    }

    try {
      const [existing] = await pool.query(
        'SELECT full_name, department, role FROM user_information WHERE email = ? LIMIT 1',
        [email]
      );
      if (existing.length === 0) {
        return res.status(404).json({ success: false, error: 'User not found.' });
      }
      const prev = existing[0];
      await pool.query(
        'UPDATE user_information SET full_name = ?, department = ?, role = ?, updated_at = NOW() WHERE email = ?',
        [fullName, department, role, email]
      );

      if ((prev.role || 'technical') !== role) {
        dispatchN8nEmailServiceWebhook('role_updated', {
          event: 'ROLE_UPDATED',
          username: email,
          email,
          name: fullName,
          full_name: fullName,
          department,
          role,
          previous_role: prev.role || 'technical',
        });
      }

      return res.json({
        success: true,
        message: `Updated ${fullName}.`,
        user: { email, full_name: fullName, department, role },
      });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  }

  // -------------------------------------------------------------
  // 6. ADMIN PORTAL: DELETE USER
  // -------------------------------------------------------------
  if (action === 'delete-user') {
    if (!email) {
      return res.status(400).json({ success: false, error: 'Email is required.' });
    }
    try {
      const [existing] = await pool.query(
        'SELECT full_name, department, role FROM user_information WHERE email = ? LIMIT 1',
        [email]
      );
      const userRecord = existing[0] || {};
      await pool.query('DELETE FROM user_information WHERE email = ?', [email]);

      dispatchN8nEmailServiceWebhook('user_deleted', {
        event: 'USER_DELETED',
        username: email,
        email,
        name: userRecord.full_name || '',
        full_name: userRecord.full_name || '',
        department: userRecord.department || '',
        role: userRecord.role || '',
      });

      return res.json({ success: true, message: 'User removed successfully.' });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  }

  // -------------------------------------------------------------
  // 7. ADMIN PORTAL: DELETE ALL EMPLOYEES (Preserves active admin)
  // -------------------------------------------------------------
  if (action === 'delete-all-users') {
    const preserveEmail = (body.preserve_email || query.preserve_email || '').trim().toLowerCase();
    try {
      const [allRows] = await pool.query('SELECT email, full_name, department, role FROM user_information');
      const toDelete = preserveEmail ? allRows.filter((r) => r.email.toLowerCase() !== preserveEmail) : allRows;
      const preservedRow = preserveEmail ? allRows.find((r) => r.email.toLowerCase() === preserveEmail) : null;

      if (preserveEmail) {
        await pool.query('DELETE FROM user_information WHERE email != ?', [preserveEmail]);
      } else {
        await pool.query('DELETE FROM user_information');
      }

      dispatchN8nEmailServiceWebhook('delete_all_users', {
        event: 'DELETE_ALL_USERS',
        deleted_count: toDelete.length,
        deleted_emails: toDelete.map((r) => r.email),
        preserved_admin: preservedRow ? {
          email: preservedRow.email,
          username: preservedRow.email,
          name: preservedRow.full_name,
          full_name: preservedRow.full_name,
          department: preservedRow.department || 'Engineering & IT',
          role: preservedRow.role || 'admin',
        } : null,
      });

      return res.json({
        success: true,
        deleted_count: toDelete.length,
        message: `Removed ${toDelete.length} employee account(s).`,
      });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  }

  // -------------------------------------------------------------
  // 8. ADMIN PORTAL: FULL SYNC DIRECTORY TO N8N DATA TABLE
  // -------------------------------------------------------------
  if (action === 'sync-users') {
    try {
      const [rows] = await pool.query(
        'SELECT id, email, full_name, department, role, created_at FROM user_information ORDER BY id ASC'
      );
      const formattedUsers = rows.map((u) => ({
        email: u.email,
        username: u.email,
        name: u.full_name,
        full_name: u.full_name,
        department: u.department || 'Engineering & IT',
        role: u.role || 'technical',
      }));

      const hookResult = await dispatchN8nEmailServiceWebhook('sync_users', {
        event: 'SYNC_USERS',
        count: formattedUsers.length,
        users: formattedUsers,
      });

      return res.json({
        success: true,
        count: formattedUsers.length,
        webhook_status: hookResult.status,
        message: `Synced ${formattedUsers.length} employee record(s) to email directory.`,
      });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  }

  // SIGNUP (Disabled by default; require Microsoft SSO or Admin provisioning)
  if (action === 'signup') {
    if (process.env.ALLOW_SELF_SIGNUP !== 'true') {
      return res.status(403).json({
        success: false,
        error: 'Self-registration is disabled. Please sign in with Microsoft or contact an Administrator to provision your account.',
      });
    }

    const fullName = (body.fullName || body.full_name || query.fullName || query.full_name || '').trim();
    const department = (body.department || query.department || 'Human Resources (HR)').trim();

    if (!email || !password || !fullName) {
      return res.status(400).json({ success: false, error: 'Please complete all required fields.' });
    }

    if (password.length < 8) {
      return res.status(400).json({ success: false, error: 'Password must be at least 8 characters long.' });
    }

    try {
      const [existing] = await pool.execute('SELECT id FROM user_information WHERE LOWER(email) = ? LIMIT 1', [email]);
      if (existing.length > 0) {
        return res.status(409).json({ success: false, error: 'An account with this email already exists. Please sign in instead.' });
      }

      const passwordHash = await bcrypt.hash(password, 10);

      const [result] = await pool.execute(
        'INSERT INTO user_information (email, full_name, department, password_hash, role, created_at, updated_at, last_login) VALUES (?, ?, ?, ?, ?, NOW(), NOW(), NOW())',
        [email, fullName, department, passwordHash, 'technical']
      );

      const user = {
        id: String(result.insertId),
        email,
        full_name: fullName,
        department,
        role: 'technical',
        created_at: new Date().toISOString(),
        last_login: new Date().toISOString(),
      };

      const token = signSessionToken(user);

      return res.json({
        success: true,
        message: 'Registration successful! Saved to Hostinger VPS database.',
        user,
        token,
      });
    } catch (err) {
      console.error('[Auth Error Signup]', err);
      return res.status(500).json({ success: false, error: 'Failed to create user account.' });
    }
  }

  // LOGIN
  if (action === 'login') {
    if (!email || !password) {
      return res.status(400).json({ success: false, error: 'Please enter both your work email and password.' });
    }

    const rateCheck = checkAuthRateLimit(`login:${req.ip}:${email}`);
    if (!rateCheck.allowed) {
      return res.status(429).json({ success: false, error: `Too many login attempts. Try again in ${rateCheck.retryAfterSec}s.` });
    }

    try {
      const [rows] = await pool.execute(
        'SELECT id, email, full_name, department, role, is_active, password_hash, must_reset_password FROM user_information WHERE LOWER(email) = ? LIMIT 1',
        [email]
      );
      if (rows.length === 0) {
        return res.status(401).json({ success: false, error: 'Invalid email or password.' });
      }

      const user = rows[0];
      if (user.is_active === 0) {
        return res.status(403).json({ success: false, error: 'Account is disabled. Please contact an Administrator.' });
      }

      const match = await bcrypt.compare(password, user.password_hash);
      if (!match) {
        return res.status(401).json({ success: false, error: 'Invalid email or password.' });
      }

      await pool.execute('UPDATE user_information SET last_login = NOW() WHERE id = ?', [user.id]);

      const token = signSessionToken(user);

      return res.json({
        success: true,
        message: 'Login successful',
        user: {
          id: String(user.id),
          email: user.email,
          full_name: user.full_name,
          department: user.department,
          role: normalizeRole(user.role),
          last_login: new Date().toISOString(),
          must_reset_password: Boolean(user.must_reset_password),
        },
        token,
      });
    } catch (err) {
      console.error('[Auth Error Login]', err);
      return res.status(500).json({ success: false, error: 'Authentication failed.' });
    }
  }

  // FORGOT PASSWORD / ISSUE TEMPORARY PASSWORD
  if (action === 'forgot-password' || action === 'reset-password') {
    if (!email) {
      return res.status(400).json({ success: false, error: 'Work email is required.' });
    }

    const rateCheck = checkAuthRateLimit(`reset:${req.ip}:${email}`);
    if (!rateCheck.allowed) {
      return res.status(429).json({ success: false, error: `Too many reset requests. Try again in ${rateCheck.retryAfterSec}s.` });
    }

    try {
      const [rows] = await pool.execute('SELECT id, full_name, is_active FROM user_information WHERE LOWER(email) = ? LIMIT 1', [email]);
      if (rows.length === 0 || rows[0].is_active === 0) {
        return res.status(404).json({ success: false, error: 'No active account found with this corporate email.' });
      }

      const tempPassword = 'TGH-' + crypto.randomBytes(12).toString('base64url');
      const passwordHash = await bcrypt.hash(tempPassword, 10);

      await pool.execute(
        'UPDATE user_information SET password_hash = ?, must_reset_password = 1, updated_at = NOW() WHERE LOWER(email) = ?',
        [passwordHash, email]
      );

      try {
        await sendTemporaryPasswordEmail(email, tempPassword);
        console.log(`[Auth] Sent temporary password email to ${email}`);
      } catch (mailErr) {
        console.error(`[Auth Mail Warning] Failed to deliver email to ${email}:`, mailErr.message);
      }

      return res.json({
        success: true,
        message: `A temporary password has been sent to your email (${email}). Please check your inbox and use it to sign in.`,
        user: {
          email,
          must_reset_password: true,
        },
      });
    } catch (err) {
      console.error('[Auth Error Forgot Password]', err);
      return res.status(500).json({ success: false, error: 'Failed to process temporary password.' });
    }
  }

  // CHANGE / SET NEW PASSWORD (Requires active authenticated session + current password)
  if (action === 'change-password') {
    const sessionUser = await requireActiveSession(req, res);
    if (!sessionUser) return;

    const currentPassword = body.currentPassword || body.oldPassword || '';
    const newPassword = body.newPassword || body.password || '';
    if (!currentPassword || !newPassword) {
      return res.status(400).json({ success: false, error: 'Current password and new password are required.' });
    }

    if (newPassword.length < 8) {
      return res.status(400).json({ success: false, error: 'New password must be at least 8 characters long.' });
    }

    try {
      const currentValid = await bcrypt.compare(String(currentPassword), sessionUser.password_hash);
      if (!currentValid) {
        return res.status(401).json({ success: false, error: 'Current password is incorrect.' });
      }

      const passwordHash = await bcrypt.hash(newPassword, 10);
      await pool.execute(
        'UPDATE user_information SET password_hash = ?, must_reset_password = 0, updated_at = NOW() WHERE id = ?',
        [passwordHash, sessionUser.id]
      );

      return res.json({
        success: true,
        message: 'Your password has been successfully updated and saved in the database!',
        user: {
          email: sessionUser.email,
          must_reset_password: false,
        },
      });
    } catch (err) {
      console.error('[Auth Error Change Password]', err);
      return res.status(500).json({ success: false, error: 'Failed to update password.' });
    }
  }

    return res.status(400).json({ success: false, error: 'Unsupported action' });
  } catch (err) {
    console.error('[Auth Controller Error]', err);
    return res.status(500).json({ success: false, error: err.message });
  }
};

// Universal route handlers for all HTTP methods (GET, POST, etc.)
app.all('/api/auth', authHandler);
app.all('/api/auth.php', authHandler);

// -----------------------------------------------------------------------------
// MICROSOFT ENTRA ID (OUTLOOK) SSO + MYSQL DIRECTORY VERIFICATION
// -----------------------------------------------------------------------------
function signOAuthState(nonce) {
  const payload = Buffer.from(
    JSON.stringify({
      nonce,
      exp: Date.now() + 10 * 60 * 1000,
    })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyOAuthState(state, cookieNonce) {
  if (!state || !cookieNonce || !String(state).includes('.')) return false;
  const [payload, sig] = String(state).split('.');
  if (!payload || !sig) return false;
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!parsed || !parsed.exp || Date.now() > parsed.exp || !parsed.nonce) return false;
    const nA = Buffer.from(String(parsed.nonce));
    const nB = Buffer.from(String(cookieNonce));
    return nA.length === nB.length && crypto.timingSafeEqual(nA, nB);
  } catch {
    return false;
  }
}

function getMicrosoftOAuthConfig(req) {
  const tenantId = String(process.env.AZURE_TENANT_ID || '').trim();
  const clientId = String(process.env.AZURE_CLIENT_ID || '').trim();
  const clientSecret = String(process.env.AZURE_CLIENT_SECRET || '').trim();
  const proto = req.headers['x-forwarded-proto'] || req.protocol || 'https';
  const host = req.headers['x-forwarded-host'] || req.get('host');
  const redirectUri = String(process.env.AZURE_REDIRECT_URI || `${proto}://${host}/api/auth/microsoft/callback`).trim();
  return { tenantId, clientId, clientSecret, redirectUri };
}

function decodeJwtPayload(jwt) {
  try {
    const parts = String(jwt || '').split('.');
    if (parts.length < 2) return null;
    return JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
  } catch {
    return null;
  }
}

app.get('/api/auth/microsoft/login', (req, res) => {
  const { tenantId, clientId, clientSecret, redirectUri } = getMicrosoftOAuthConfig(req);
  if (!tenantId || !clientId || !clientSecret) {
    return res.redirect('/?auth_error=' + encodeURIComponent('Microsoft SSO is not configured on the server (missing AZURE_TENANT_ID / AZURE_CLIENT_ID / AZURE_CLIENT_SECRET).'));
  }
  const nonce = crypto.randomBytes(16).toString('hex');
  const state = signOAuthState(nonce);
  res.cookie('oauth_state_nonce', nonce, {
    httpOnly: true,
    sameSite: 'lax',
    secure: IS_PRODUCTION,
    maxAge: 10 * 60 * 1000,
    path: '/api/auth/microsoft',
  });
  const params = new URLSearchParams({
    client_id: clientId,
    response_type: 'code',
    redirect_uri: redirectUri,
    response_mode: 'query',
    scope: 'openid profile email User.Read',
    state,
    prompt: 'select_account',
  });
  return res.redirect(`https://login.microsoftonline.com/${encodeURIComponent(tenantId)}/oauth2/v2.0/authorize?${params.toString()}`);
});

app.get('/api/auth/microsoft/callback', async (req, res) => {
  const { error, error_description: errorDesc, code, state } = req.query || {};
  const cookieNonce = getCookieValue(req, 'oauth_state_nonce');
  res.clearCookie('oauth_state_nonce', { path: '/api/auth/microsoft' });
  if (error) {
    return res.redirect('/?auth_error=' + encodeURIComponent(String(errorDesc || error)));
  }
  if (!code || !verifyOAuthState(state, cookieNonce)) {
    return res.redirect('/?auth_error=' + encodeURIComponent('Invalid or expired Microsoft login session. Please try again.'));
  }
  if (!pool) {
    return res.redirect('/?auth_error=' + encodeURIComponent('Database is initializing. Please try again in a moment.'));
  }

  const { tenantId, clientId, clientSecret, redirectUri } = getMicrosoftOAuthConfig(req);
  try {
    const tokenRes = await fetch(`https://login.microsoftonline.com/${encodeURIComponent(tenantId)}/oauth2/v2.0/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        code: String(code),
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
        scope: 'openid profile email User.Read',
      }).toString(),
    });

    const tokenData = await tokenRes.json();
    if (!tokenRes.ok || !tokenData.access_token) {
      const msg = tokenData?.error_description || tokenData?.error || 'Failed to exchange Microsoft authorization code.';
      return res.redirect('/?auth_error=' + encodeURIComponent(msg));
    }

    const claims = decodeJwtPayload(tokenData.id_token) || {};
    let msEmail = String(claims.email || claims.preferred_username || claims.upn || '').trim().toLowerCase();

    if (!msEmail) {
      const meRes = await fetch('https://graph.microsoft.com/v1.0/me', {
        headers: { Authorization: `Bearer ${tokenData.access_token}` },
      });
      if (meRes.ok) {
        const me = await meRes.json();
        msEmail = String(me.mail || me.userPrincipalName || '').trim().toLowerCase();
      }
    }

    if (!msEmail || !isValidCompanyEmail(msEmail)) {
      return res.redirect(
        '/?auth_error=' +
          encodeURIComponent(`Access restricted: Only official ${COMPANY_DOMAIN} Outlook accounts are allowed.`)
      );
    }

    // Verify user is provisioned and active in our MySQL user_information table
    const [rows] = await pool.query(
      'SELECT id, email, full_name, department, role, is_active FROM user_information WHERE LOWER(email) = ? LIMIT 1',
      [msEmail]
    );

    if (rows.length === 0) {
      return res.redirect(
        '/?auth_error=' +
          encodeURIComponent(
            `Access Denied: Your Outlook account (${msEmail}) is valid, but not provisioned in the HR Agent directory. Please contact your Administrator.`
          )
      );
    }

    const dbUser = rows[0];
    if (dbUser.is_active === 0) {
      return res.redirect(
        '/?auth_error=' + encodeURIComponent('Access Denied: Your account is currently disabled. Please contact an Administrator.')
      );
    }

    await pool.query('UPDATE user_information SET last_login = NOW() WHERE id = ?', [dbUser.id]);
    const sessionToken = signSessionToken(dbUser);
    return res.redirect(`/#sso_token=${encodeURIComponent(sessionToken)}`);
  } catch (err) {
    console.error('[Microsoft SSO Callback Error]', err);
    return res.redirect('/?auth_error=' + encodeURIComponent('Microsoft sign-in failed: ' + err.message));
  }
});

function hasValidServiceBasicAuth(req) {
  const expectedBasic = getN8nWebhookBasicAuthHeader();
  const incomingAuth = String(req.headers?.authorization || '');
  return Boolean(
    expectedBasic &&
    incomingAuth.length === expectedBasic.length &&
    crypto.timingSafeEqual(Buffer.from(incomingAuth), Buffer.from(expectedBasic))
  );
}

// -----------------------------------------------------------------------------
// QUOTA CONTROLLER & SERVER-SIDE ALERT SWEEP (Pre-Flight Gate for n8n & Admin)
// -----------------------------------------------------------------------------
function getIstTodayBounds() {
  try {
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    const todayDateStr = formatter.format(new Date());
    return {
      todayDateStr,
      todayStartTime: new Date(`${todayDateStr}T00:00:00+05:30`).getTime(),
    };
  } catch (e) {
    const fallback = new Date();
    fallback.setHours(0, 0, 0, 0);
    return {
      todayDateStr: fallback.toISOString().slice(0, 10),
      todayStartTime: fallback.getTime(),
    };
  }
}

async function fetchAnalyticsLogs() {
  try {
    const feedUrl = process.env.N8N_WEBHOOK_URL || 'https://n8n.srv1901759.hstgr.cloud/webhook/hr-agent-analytics-live';
    const basicAuth = getN8nWebhookBasicAuthHeader();
    const feedHeaders = { Accept: 'application/json' };
    if (basicAuth) feedHeaders.Authorization = basicAuth;
    const feedRes = await fetch(feedUrl, { headers: feedHeaders });
    if (!feedRes.ok) {
      console.warn(`[Quota Check] Analytics feed returned HTTP ${feedRes.status}`);
      return null;
    }
    const data = await feedRes.json();
    return Array.isArray(data) ? data : [];
  } catch (e) {
    console.warn('[Quota Check] Failed to fetch analytics feed:', e.message);
    return null;
  }
}

const inFlightServerQuotaAlerts = new Set();

async function dispatchServerQuotaAlertIfNeeded(empUsage, settings) {
  if (!empUsage || !empUsage.isExceeded || !pool) return false;

  const intervalHours = Number(settings.alert_interval_hours) || 6;
  const cooldownMs = intervalHours * 60 * 60 * 1000;
  const alertKey = (empUsage.email || empUsage.name || 'unknown').trim().toLowerCase();
  const lockKey = `${alertKey}_${empUsage.dateStr}`;
  if (inFlightServerQuotaAlerts.has(lockKey)) return false;

  inFlightServerQuotaAlerts.add(lockKey);
  try {
    let alertsSent = {};
    try {
      alertsSent = JSON.parse(settings.alerts_sent_json || '{}') || {};
    } catch {
      alertsSent = {};
    }

    const lastSentAt = Number(alertsSent[alertKey] || 0);
    if (lastSentAt && Date.now() - lastSentAt < cooldownMs) {
      return false;
    }

    alertsSent[alertKey] = Date.now();
    await pool.query('UPDATE quota_settings SET alerts_sent_json = ? WHERE id = 1', [JSON.stringify(alertsSent)]);
    settings.alerts_sent_json = JSON.stringify(alertsSent);

    const targetUrl = String(settings.teams_webhook_url || '').trim() || 'https://n8n.srv1901759.hstgr.cloud/webhook/tgh-software-solutions-quota-alert';
    const basicAuth = getN8nWebhookBasicAuthHeader();
    const headers = { 'Content-Type': 'application/json', Accept: 'application/json' };
    if (basicAuth) headers.Authorization = basicAuth;

    const payload = {
      event: 'QUOTA_EXCEEDED',
      alertType: 'DAILY_LIMIT_BREACH',
      severity: 'WARNING',
      employeeName: empUsage.name,
      employeeEmail: empUsage.email,
      department: 'Engineering & IT',
      todayQueries: empUsage.todayQueries,
      queryLimit: empUsage.queryLimit,
      queryPercentage: empUsage.queryPercentage,
      todayTokens: empUsage.todayTokens,
      tokenLimit: empUsage.tokenLimit,
      tokenPercentage: empUsage.tokenPercentage,
      exceededMetric: empUsage.exceededMetric,
      date: empUsage.dateStr,
      timestamp: new Date().toISOString(),
      channel: 'Microsoft Teams',
      summary: `⚠️ Quota Alert: ${empUsage.name} exceeded daily allowance: ${empUsage.todayQueries}/${empUsage.queryLimit} queries, ${empUsage.todayTokens.toLocaleString()}/${empUsage.tokenLimit.toLocaleString()} tokens.`,
    };

    const res = await fetch(targetUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });
    console.log(`[Quota Alert] Server dispatched Teams alert for ${empUsage.name} (${empUsage.exceededMetric}) -> HTTP ${res.status}`);
    return res.ok;
  } catch (err) {
    console.error(`[Quota Alert] Server dispatch failed for ${empUsage.name}:`, err.message);
    return false;
  } finally {
    inFlightServerQuotaAlerts.delete(lockKey);
  }
}

let inFlightUsageSync = null;

async function syncTodayUsageFromAnalyticsFeed(settings) {
  if (!pool) return [];
  if (inFlightUsageSync) return inFlightUsageSync;
  inFlightUsageSync = (async () => {
    try {
      return await _runSyncTodayUsageFromAnalyticsFeed(settings);
    } finally {
      inFlightUsageSync = null;
    }
  })();
  return inFlightUsageSync;
}

async function _runSyncTodayUsageFromAnalyticsFeed(settings) {
  if (!pool) return [];
  const logs = await fetchAnalyticsLogs();
  if (!logs || logs.length === 0) return [];

  const resets = JSON.parse(settings.resets_json || '{}');
  const globalResetTime = settings.global_reset_at ? new Date(settings.global_reset_at).getTime() : 0;
  const { todayStartTime, todayDateStr } = getIstTodayBounds();

  const [userRows] = await pool.query('SELECT email, full_name FROM user_information');
  const canonicalUsers = userRows.map((u) => {
    const email = String(u.email || '').trim().toLowerCase();
    const name = String(u.full_name || '').trim();
    const nameLower = name.toLowerCase();
    const words = nameLower.split(/\s+/).filter((w) => w.length >= 3);
    return { email, name, nameLower, words };
  });

  const resolveUser = (rawEmail, rawName) => {
    const le = String(rawEmail || '').trim().toLowerCase();
    const ln = String(rawName || '').trim().toLowerCase();
    if (le) {
      const byEmail = canonicalUsers.find((u) => u.email === le);
      if (byEmail) return byEmail;
    }
    if (ln) {
      const byExact = canonicalUsers.find((u) => u.nameLower && u.nameLower === ln);
      if (byExact) return byExact;
      const logWords = ln.split(/\s+/).filter((w) => w.length >= 3);
      if (logWords.length > 0) {
        const byWords = canonicalUsers.find(
          (u) => u.words.length > 0 && u.words.every((w) => logWords.includes(w))
        ) || canonicalUsers.find(
          (u) => u.words.length > 0 && logWords.every((w) => u.words.includes(w))
        );
        if (byWords) return byWords;
      }
    }
    return null;
  };

  const byEmail = new Map();
  for (const log of logs) {
    const logTime = log.createdAt ? new Date(log.createdAt).getTime() : 0;
    if (!logTime || logTime < todayStartTime) continue;
    if (globalResetTime && logTime <= globalResetTime) continue;

    const rawName = String(log.NAME || log.name || log.EmployeeName || '').trim();
    const rawEmail = String(log.EMAIL || log.email || '').trim();
    const matched = resolveUser(rawEmail, rawName);
    const key = (matched?.email || rawEmail || rawName).toLowerCase();
    if (!key) continue;

    let empQueriesResetTime = 0;
    let empTokensResetTime = 0;
    const matchName = matched?.nameLower || rawName.toLowerCase();
    for (const [rKey, resetObj] of Object.entries(resets || {})) {
      const k = rKey.toLowerCase();
      const rEmail = String(resetObj?.employeeEmail || resetObj?.email || '').trim().toLowerCase();
      const rName = String(resetObj?.employeeName || (k.includes('@') ? '' : k)).trim().toLowerCase();
      if ((key && (rEmail === key || k === key)) || (matchName && rName && rName === matchName)) {
        const fallbackT = resetObj.timestamp || (!resetObj.resetQueriesAt && !resetObj.resetTokensAt && resetObj.resetAt ? new Date(resetObj.resetAt).getTime() : 0);
        const qT = Number(resetObj.resetQueriesAt || fallbackT || 0);
        const tT = Number(resetObj.resetTokensAt || fallbackT || 0);
        if (qT > empQueriesResetTime) empQueriesResetTime = qT;
        if (tT > empTokensResetTime) empTokensResetTime = tT;
      }
    }

    const entry = byEmail.get(key) || {
      email: key,
      name: matched?.name || rawName || key,
      todayQueries: 0,
      todayTokens: 0,
    };

    if (!empQueriesResetTime || logTime > empQueriesResetTime) {
      entry.todayQueries += 1;
    }
    if (!empTokensResetTime || logTime > empTokensResetTime) {
      const pt = Number(log.PROMPT_TOKENS || log.promptTokens || 0);
      const ct = Number(log.COMPLETION_TOKENS || log.completionTokens || 0);
      const tt = Number(log.TOTAL_TOKENS || log.totalTokens || (pt + ct));
      entry.todayTokens += tt;
    }
    byEmail.set(key, entry);
  }

  for (const emp of byEmail.values()) {
    await pool.query(
      `INSERT INTO employee_daily_usage (usage_date, email, employee_name, queries_used, tokens_used)
       VALUES (?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         queries_used = GREATEST(queries_used, VALUES(queries_used)),
         tokens_used = GREATEST(tokens_used, VALUES(tokens_used)),
         employee_name = COALESCE(NULLIF(VALUES(employee_name), ''), employee_name)`,
      [todayDateStr, emp.email, emp.name, emp.todayQueries, emp.todayTokens]
    );
  }

  return Array.from(byEmail.values());
}

async function runServerQuotaAlertSweep() {
  if (!pool) return;
  try {
    const [rows] = await pool.query('SELECT * FROM quota_settings WHERE id = 1 LIMIT 1');
    const settings = rows[0];
    if (!settings) return;

    const synced = await syncTodayUsageFromAnalyticsFeed(settings);
    if (!synced || synced.length === 0) return;

    const msgLimit = Number(settings.daily_message_limit) || 5;
    const tknLimit = Number(settings.daily_token_limit) || 25000;
    const { todayDateStr } = getIstTodayBounds();

    for (const emp of synced) {
      const queryExceeded = msgLimit > 0 && emp.todayQueries >= msgLimit;
      const tokenExceeded = tknLimit > 0 && emp.todayTokens >= tknLimit;
      if (!queryExceeded && !tokenExceeded) continue;

      await dispatchServerQuotaAlertIfNeeded(
        {
          name: emp.name,
          email: emp.email,
          todayQueries: emp.todayQueries,
          queryLimit: msgLimit,
          queryPercentage: msgLimit > 0 ? Math.round((emp.todayQueries / msgLimit) * 100) : 0,
          todayTokens: emp.todayTokens,
          tokenLimit: tknLimit,
          tokenPercentage: tknLimit > 0 ? Math.round((emp.todayTokens / tknLimit) * 100) : 0,
          exceededMetric: queryExceeded && tokenExceeded ? 'both' : queryExceeded ? 'queries' : 'tokens',
          isExceeded: true,
          dateStr: todayDateStr,
        },
        settings
      );
    }
  } catch (err) {
    console.error('[Quota Alert Sweep] Error:', err.message);
  }
}

const quotaHandler = async (req, res) => {
  const action = req.query.action || req.body?.action || 'check';

  try {
    if (!pool) {
      return res.status(503).json({ success: false, error: 'Database service is initializing' });
    }

    // Load settings from quota_settings table (ensure row id=1 exists so updates never silently affect 0 rows)
    let [rows] = await pool.query('SELECT * FROM quota_settings WHERE id = 1 LIMIT 1');
    if (rows.length === 0) {
      try {
        await pool.query(
          `INSERT IGNORE INTO quota_settings (id, daily_message_limit, daily_token_limit, alert_interval_hours, teams_webhook_url, resets_json)
           VALUES (1, 5, 25000, 6, 'https://n8n.srv1901759.hstgr.cloud/webhook/tgh-software-solutions-quota-alert', '{}')`
        );
        [rows] = await pool.query('SELECT * FROM quota_settings WHERE id = 1 LIMIT 1');
      } catch (initErr) {
        console.warn('[Quota] Could not auto-initialize quota_settings row 1:', initErr.message);
      }
    }
    const settings = rows[0] || {
      daily_message_limit: 5,
      daily_token_limit: 25000,
      alert_interval_hours: 6,
      teams_webhook_url: 'https://n8n.srv1901759.hstgr.cloud/webhook/tgh-software-solutions-quota-alert',
      resets_json: '{}',
      global_reset_at: null,
    };

    const resets = JSON.parse(settings.resets_json || '{}');
    const msgLimit = Number(settings.daily_message_limit) || 5;
    const tknLimit = Number(settings.daily_token_limit) || 25000;

    const userParam = (req.query.user || req.body?.user || '').trim().replace(/^["']|["']$/g, '');
    const emailParam = (req.query.email || req.body?.email || '').trim().replace(/^["']|["']$/g, '');

    // Return general config/token limits ONLY when authenticated (user session or n8n service Basic Auth)
    if (!userParam && !emailParam && (action === 'get-config' || action === 'config' || action === 'tokens' || action === 'get-tokens' || action === 'limits')) {
      let isAdminUser = false;
      let sessionUser = null;
      if (!hasValidServiceBasicAuth(req)) {
        sessionUser = await requireActiveSession(req, res);
        if (!sessionUser) return;
        isAdminUser = normalizeRole(sessionUser.role) === 'admin';
      } else {
        isAdminUser = true;
      }

      let scopedResets = resets;
      if (!isAdminUser && sessionUser) {
        const sEmail = String(sessionUser.email || '').trim().toLowerCase();
        const sName = String(sessionUser.full_name || '').trim().toLowerCase();
        scopedResets = {};
        for (const [k, rObj] of Object.entries(resets || {})) {
          const kl = k.toLowerCase();
          const rEmail = String(rObj?.employeeEmail || rObj?.email || '').trim().toLowerCase();
          const rName = String(rObj?.employeeName || '').trim().toLowerCase();
          if ((sEmail && (rEmail === sEmail || kl === sEmail)) || (sName && (rName === sName || kl === sName))) {
            scopedResets[k] = rObj;
          }
        }
      }

      return res.json({
        success: true,
        dailyTokenLimit: tknLimit,
        dailyMessageLimit: msgLimit,
        alertIntervalHours: settings.alert_interval_hours || 6,
        ...(isAdminUser ? { teamsWebhookUrl: settings.teams_webhook_url } : {}),
        config: {
          dailyMessageLimit: msgLimit,
          dailyTokenLimit: tknLimit,
          alertIntervalHours: settings.alert_interval_hours || 6,
          ...(isAdminUser ? { teamsWebhookUrl: settings.teams_webhook_url } : {}),
          resets: scopedResets,
          globalResetAt: settings.global_reset_at,
        },
      });
    }

    if (action === 'set-config' || action === 'reset-user' || action === 'reset-all') {
      const adminUser = await requireAdmin(req, res);
      if (!adminUser) return;
    }

    if (action === 'set-config') {
      const newMsg = req.body?.dailyMessageLimit ? Number(req.body.dailyMessageLimit) : msgLimit;
      const newTkn = req.body?.dailyTokenLimit ? Number(req.body.dailyTokenLimit) : tknLimit;
      const newInt = req.body?.alertIntervalHours ? Number(req.body.alertIntervalHours) : settings.alert_interval_hours;
      const newUrl = req.body?.teamsWebhookUrl || settings.teams_webhook_url;

      await pool.query(
        'UPDATE quota_settings SET daily_message_limit = ?, daily_token_limit = ?, alert_interval_hours = ?, teams_webhook_url = ? WHERE id = 1',
        [newMsg, newTkn, newInt, newUrl]
      );
      return res.json({ success: true, message: 'Quota settings updated in database' });
    }

    if (action === 'reset-user') {
      const empName = (req.body?.employeeName || req.query.user || '').trim();
      const empEmail = (req.body?.employeeEmail || req.query.email || '').trim().toLowerCase();
      const rawType = String(req.body?.resetType || req.query.resetType || 'all').trim().toLowerCase();
      const resetType = rawType === 'queries' ? 'queries' : rawType === 'tokens' ? 'tokens' : 'all';
      const resetKey = empEmail || empName.toLowerCase();
      if (resetKey) {
        if (empEmail && empName && resets[empName.toLowerCase()]) {
          delete resets[empName.toLowerCase()];
        }
        const nowTs = Date.now();
        const nowIso = new Date(nowTs).toISOString();
        const existing = resets[resetKey] || {};
        resets[resetKey] = {
          ...existing,
          employeeName: empName || existing.employeeName || '',
          employeeEmail: empEmail || existing.employeeEmail || '',
          resetAt: nowIso,
          ...(resetType === 'all' ? { timestamp: nowTs } : {}),
          resetQueriesAt: resetType === 'queries' || resetType === 'all' ? nowTs : (existing.resetQueriesAt || existing.timestamp || 0),
          resetTokensAt: resetType === 'tokens' || resetType === 'all' ? nowTs : (existing.resetTokensAt || existing.timestamp || 0),
        };
        await pool.query('UPDATE quota_settings SET resets_json = ? WHERE id = 1', [JSON.stringify(resets)]);
        const { todayDateStr } = getIstTodayBounds();
        if (empEmail) {
          if (resetType === 'queries') {
            await pool.query('UPDATE employee_daily_usage SET queries_used = 0 WHERE usage_date = ? AND LOWER(email) = ?', [todayDateStr, empEmail]);
          } else if (resetType === 'tokens') {
            await pool.query('UPDATE employee_daily_usage SET tokens_used = 0 WHERE usage_date = ? AND LOWER(email) = ?', [todayDateStr, empEmail]);
          } else {
            await pool.query('UPDATE employee_daily_usage SET queries_used = 0, tokens_used = 0 WHERE usage_date = ? AND LOWER(email) = ?', [todayDateStr, empEmail]);
          }
        }
      }
      const label = resetType === 'queries' ? 'query count' : resetType === 'tokens' ? 'token count' : 'quota';
      return res.json({ success: true, message: `Daily ${label} for ${empName || empEmail} reset to 0 in database` });
    }

    if (action === 'reset-all') {
      const now = new Date().toISOString();
      const { todayDateStr } = getIstTodayBounds();
      await pool.query('UPDATE quota_settings SET resets_json = "{}", global_reset_at = ? WHERE id = 1', [now]);
      await pool.query('DELETE FROM employee_daily_usage WHERE usage_date = ?', [todayDateStr]);
      return res.json({ success: true, message: 'All quotas reset to 0 in database' });
    }

    // Record per-query usage directly into MySQL (`employee_daily_usage`)
    if (action === 'record-usage') {
      if (!hasValidServiceBasicAuth(req)) {
        const sessionUser = await requireActiveSession(req, res);
        if (!sessionUser) return;
      }

      const rawEmail = String(req.body?.email || req.query.email || '').trim().toLowerCase();
      const rawName = String(req.body?.name || req.body?.employeeName || req.query.user || '').trim();
      const identifier = rawEmail || rawName.toLowerCase();
      if (!identifier) {
        return res.status(400).json({ success: false, error: 'email or user is required' });
      }

      const queriesDelta = Math.max(0, Number(req.body?.queries ?? req.query.queries ?? 1) || 0);
      const tokensDelta = Math.max(0, Number(req.body?.tokens ?? req.body?.totalTokens ?? req.query.tokens ?? 0) || 0);
      const { todayDateStr } = getIstTodayBounds();

      await pool.query(
        `INSERT INTO employee_daily_usage (usage_date, email, employee_name, queries_used, tokens_used)
         VALUES (?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           queries_used = queries_used + VALUES(queries_used),
           tokens_used = tokens_used + VALUES(tokens_used),
           employee_name = COALESCE(NULLIF(VALUES(employee_name), ''), employee_name)`,
        [todayDateStr, identifier, rawName || null, queriesDelta, tokensDelta]
      );

      const [usageRows] = await pool.query(
        'SELECT email, employee_name, queries_used, tokens_used FROM employee_daily_usage WHERE usage_date = ? AND email = ? LIMIT 1',
        [todayDateStr, identifier]
      );
      const row = usageRows[0] || { email: identifier, employee_name: rawName, queries_used: queriesDelta, tokens_used: tokensDelta };
      const todayQueries = Number(row.queries_used || 0);
      const todayTokens = Number(row.tokens_used || 0);
      const queriesExceeded = msgLimit > 0 && todayQueries >= msgLimit;
      const tokensExceeded = tknLimit > 0 && todayTokens >= tknLimit;
      const isExceeded = queriesExceeded || tokensExceeded;
      const queryPct = msgLimit > 0 ? Math.round((todayQueries / msgLimit) * 100) : 0;
      const tokenPct = tknLimit > 0 ? Math.round((todayTokens / tknLimit) * 100) : 0;

      if (isExceeded) {
        dispatchServerQuotaAlertIfNeeded(
          {
            name: row.employee_name || rawName || identifier,
            email: row.email || identifier,
            todayQueries,
            queryLimit: msgLimit,
            queryPercentage: queryPct,
            todayTokens,
            tokenLimit: tknLimit,
            tokenPercentage: tokenPct,
            exceededMetric: queriesExceeded && tokensExceeded ? 'both' : queriesExceeded ? 'queries' : 'tokens',
            isExceeded: true,
            dateStr: todayDateStr,
          },
          settings
        ).catch(() => {});
      }

      return res.json({
        success: true,
        usageDate: todayDateStr,
        email: row.email,
        employeeName: row.employee_name || rawName || identifier,
        todayQueries,
        todayTokens,
        dailyMessageLimit: msgLimit,
        dailyTokenLimit: tknLimit,
        isExceeded,
      });
    }

    // Return all users' today usage & quota status directly from MySQL (no n8n audit log call)
    if (action === 'all-usage') {
      if (!hasValidServiceBasicAuth(req)) {
        const sessionUser = await requireActiveSession(req, res);
        if (!sessionUser) return;
      }

      const { todayDateStr } = getIstTodayBounds();
      await syncTodayUsageFromAnalyticsFeed(settings).catch(() => {});
      const [userRows] = await pool.query(
        'SELECT email, full_name, department, role FROM user_information ORDER BY full_name ASC, email ASC'
      );
      const [usageRows] = await pool.query(
        'SELECT email, employee_name, queries_used, tokens_used, updated_at FROM employee_daily_usage WHERE usage_date = ?',
        [todayDateStr]
      );

      const usageMap = new Map();
      for (const u of usageRows) {
        usageMap.set(String(u.email || '').trim().toLowerCase(), u);
      }

      const seenEmails = new Set();
      const users = [];

      const buildEntry = (email, name, department, role, usage) => {
        const todayQueries = Number(usage?.queries_used || 0);
        const todayTokens = Number(usage?.tokens_used || 0);
        const queriesExceeded = msgLimit > 0 && todayQueries >= msgLimit;
        const tokensExceeded = tknLimit > 0 && todayTokens >= tknLimit;
        const isExceeded = queriesExceeded || tokensExceeded;
        const queryPercentage = msgLimit > 0 ? Math.round((todayQueries / msgLimit) * 100) : 0;
        const tokenPercentage = tknLimit > 0 ? Math.round((todayTokens / tknLimit) * 100) : 0;
        const isNearLimit = !isExceeded && (queryPercentage >= 85 || tokenPercentage >= 85);
        return {
          email,
          name: name || usage?.employee_name || email,
          department: department || '',
          role: role || 'employee',
          todayQueries,
          todayTokens,
          dailyMessageLimit: msgLimit,
          dailyTokenLimit: tknLimit,
          remainingQueries: Math.max(0, msgLimit - todayQueries),
          remainingTokens: Math.max(0, tknLimit - todayTokens),
          queryPercentage,
          tokenPercentage,
          status: isExceeded ? 'EXCEEDED' : isNearLimit ? 'NEAR_LIMIT' : 'NORMAL',
          exceededMetric: queriesExceeded && tokensExceeded ? 'both' : queriesExceeded ? 'queries' : tokensExceeded ? 'tokens' : 'none',
          updatedAt: usage?.updated_at || null,
        };
      };

      for (const u of userRows) {
        const email = String(u.email || '').trim().toLowerCase();
        if (!email) continue;
        seenEmails.add(email);
        users.push(buildEntry(email, u.full_name, u.department, u.role, usageMap.get(email)));
      }

      for (const [email, usage] of usageMap.entries()) {
        if (seenEmails.has(email)) continue;
        users.push(buildEntry(email, usage.employee_name || email, '', 'employee', usage));
      }

      return res.json({
        success: true,
        source: 'mysql:employee_daily_usage',
        usageDate: todayDateStr,
        dailyMessageLimit: msgLimit,
        dailyTokenLimit: tknLimit,
        totalUsers: users.length,
        exceededCount: users.filter(u => u.status === 'EXCEEDED').length,
        users,
      });
    }

    // User Telemetry & Pre-flight Gate Check (Requires active session OR valid service-to-service Basic Auth)
    if (action === 'check' || action === 'tokens' || action === 'get-tokens' || action === 'usage' || userParam || emailParam) {
      if (!hasValidServiceBasicAuth(req)) {
        const sessionUser = await requireActiveSession(req, res);
        if (!sessionUser) return;
      }

      if (!userParam && !emailParam) {
        return res.status(400).json({ allowed: false, error: 'User identifier required (pass ?user=name or ?email=email)' });
      }

      // Fetch live audit logs from n8n webhook (with Basic Auth header when configured)
      const logs = await fetchAnalyticsLogs();
      if (logs === null) {
        return res.status(502).json({
          allowed: false,
          status: 'FEED_UNAVAILABLE',
          error: 'Unable to verify usage logs from analytics feed',
          replyMessage: '⚠️ Unable to verify your daily usage right now. Please try again in a moment.',
        });
      }

      const targetName = userParam.toLowerCase();
      const targetEmail = emailParam.toLowerCase();

      // Compute today's start in IST (Asia/Kolkata, UTC+5:30) to exactly match India business hours and browser UI
      const { todayDateStr, todayStartTime } = getIstTodayBounds();

      let todayQueries = 0;
      let todayTokens = 0;

      // Helper for fuzzy multi-word token overlap
      const checkFuzzyMatch = (target, cand) => {
        if (!target || !cand) return false;
        if (target === cand || cand.includes(target) || target.includes(cand)) return true;
        const targetWords = target.split(/\s+/).filter(w => w.length >= 3);
        const candWords = cand.split(/\s+/).filter(w => w.length >= 3);
        if (targetWords.length > 0 && candWords.length > 0) {
          const common = targetWords.filter(w => candWords.includes(w) || cand.includes(w));
          if (common.length >= 1) return true;
        }
        return false;
      };

      // Resolve name from logs when only email is passed so resets match across email aliases
      let resolvedTargetName = targetName;
      if (!resolvedTargetName && targetEmail) {
        const matchedLog = (logs || []).find((l) => {
          const le = String(l.EMAIL || l.email || '').trim().toLowerCase();
          return le && le === targetEmail && (l.NAME || l.name || l.EmployeeName);
        });
        if (matchedLog) {
          resolvedTargetName = String(matchedLog.NAME || matchedLog.name || matchedLog.EmployeeName || '').trim().toLowerCase();
        }
      }

      // Find user-specific reset timestamps (supports independent queries vs tokens resets)
      let empQueriesResetTime = 0;
      let empTokensResetTime = 0;
      const targetWords = resolvedTargetName ? resolvedTargetName.split(/\s+/).filter(w => w.length >= 3) : [];
      for (const [key, resetObj] of Object.entries(resets || {})) {
        const k = key.toLowerCase();
        const rEmail = String(resetObj?.employeeEmail || resetObj?.email || '').trim().toLowerCase();
        const rName = String(resetObj?.employeeName || (k.includes('@') ? '' : k)).trim().toLowerCase();

        const isEmailMatch = Boolean(targetEmail && ((rEmail && rEmail === targetEmail) || k === targetEmail));
        const isExactNameMatch = Boolean(resolvedTargetName && rName && rName === resolvedTargetName);

        let isMultiWordNameMatch = false;
        if (!isEmailMatch && !isExactNameMatch && targetWords.length >= 2 && rName) {
          const rWords = rName.split(/\s+/).filter(w => w.length >= 3);
          const overlapCount = targetWords.filter(w => rWords.includes(w)).length;
          if (overlapCount >= 2) {
            isMultiWordNameMatch = true;
          }
        }

        if (isEmailMatch || isExactNameMatch || isMultiWordNameMatch) {
          const fallbackT = resetObj.timestamp || (!resetObj.resetQueriesAt && !resetObj.resetTokensAt && resetObj.resetAt ? new Date(resetObj.resetAt).getTime() : 0);
          const qT = Number(resetObj.resetQueriesAt || fallbackT || 0);
          const tT = Number(resetObj.resetTokensAt || fallbackT || 0);
          if (qT > empQueriesResetTime) empQueriesResetTime = qT;
          if (tT > empTokensResetTime) empTokensResetTime = tT;
        }
      }
      const globalResetTime = settings.global_reset_at ? new Date(settings.global_reset_at).getTime() : 0;

      (logs || []).forEach(log => {
        const logName = String(log.NAME || log.name || log.EmployeeName || '').trim().toLowerCase();
        const logEmail = String(log.EMAIL || log.email || '').trim().toLowerCase();
        const matches = targetEmail
          ? Boolean((logEmail && logEmail === targetEmail) || (!logEmail && resolvedTargetName && logName && logName === resolvedTargetName))
          : Boolean(targetName && checkFuzzyMatch(targetName, logName));

        if (matches) {
          const logTime = log.createdAt ? new Date(log.createdAt).getTime() : Date.now();
          if (logTime >= todayStartTime) {
            if (globalResetTime && logTime <= globalResetTime) return;

            if (!empQueriesResetTime || logTime > empQueriesResetTime) {
              todayQueries++;
            }
            if (!empTokensResetTime || logTime > empTokensResetTime) {
              const pt = Number(log.PROMPT_TOKENS || log.promptTokens || 0);
              const ct = Number(log.COMPLETION_TOKENS || log.completionTokens || 0);
              const tt = Number(log.TOTAL_TOKENS || log.totalTokens || (pt + ct));
              todayTokens += tt;
            }
          }
        }
      });

      const queriesExceeded = (msgLimit > 0 && todayQueries >= msgLimit);
      const tokensExceeded = (tknLimit > 0 && todayTokens >= tknLimit);
      const isExceeded = queriesExceeded || tokensExceeded;

      const queryPct = msgLimit > 0 ? Math.round((todayQueries / msgLimit) * 100) : 0;
      const tokenPct = tknLimit > 0 ? Math.round((todayTokens / tknLimit) * 100) : 0;
      const isNearLimit = !isExceeded && (queryPct >= 85 || tokenPct >= 85);

      if (isExceeded) {
        dispatchServerQuotaAlertIfNeeded(
          {
            name: userParam || emailParam,
            email: emailParam || '',
            todayQueries,
            queryLimit: msgLimit,
            queryPercentage: queryPct,
            todayTokens,
            tokenLimit: tknLimit,
            tokenPercentage: tokenPct,
            exceededMetric: queriesExceeded && tokensExceeded ? 'both' : queriesExceeded ? 'queries' : 'tokens',
            isExceeded: true,
            dateStr: todayDateStr,
          },
          settings
        ).catch(() => {});

        const limitDesc = queriesExceeded ? `${todayQueries}/${msgLimit} questions` : `${todayTokens.toLocaleString()} / ${tknLimit.toLocaleString()} tokens`;
        return res.json({
          allowed: false,
          status: 'EXCEEDED',
          reason: queriesExceeded ? 'DAILY_MESSAGE_LIMIT_REACHED' : 'DAILY_TOKEN_LIMIT_REACHED',
          employee: userParam || emailParam,
          todayQueries,
          queryPercentage: queryPct,
          dailyMessageLimit: msgLimit,
          todayTokens,
          tokenPercentage: tokenPct,
          dailyTokenLimit: tknLimit,
          replyMessage: `⚠️ **Daily Quota Exceeded**: You have used your daily allowance (${limitDesc}). Your request was paused to conserve resources. Please contact the HR team for additional access.`,
          timestamp: new Date().toISOString(),
        });
      }

      return res.json({
        allowed: true,
        status: isNearLimit ? 'NEAR_LIMIT' : 'NORMAL',
        nearLimit: isNearLimit,
        employee: userParam || emailParam,
        todayQueries,
        queryPercentage: queryPct,
        remainingQueries: Math.max(0, msgLimit - todayQueries),
        dailyMessageLimit: msgLimit,
        todayTokens,
        tokenPercentage: tokenPct,
        remainingTokens: Math.max(0, tknLimit - todayTokens),
        dailyTokenLimit: tknLimit,
        timestamp: new Date().toISOString(),
      });
    }

    return res.status(400).json({ success: false, error: 'Unknown action' });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
};

app.all('/api/quota', quotaHandler);
app.all('/api/quota.php', quotaHandler);

// -----------------------------------------------------------------------------
// N8N CORS PROXY (Enables seamless queries to n8n webhook without browser CORS)
// -----------------------------------------------------------------------------
function getN8nWebhookBasicAuthHeader() {
  const user = process.env.N8N_WEBHOOK_BASIC_USER;
  const pass = process.env.N8N_WEBHOOK_BASIC_PASS;
  if (user !== undefined && pass !== undefined && (user !== '' || pass !== '')) {
    return `Basic ${Buffer.from(`${user}:${pass}`).toString('base64')}`;
  }
  const combined = process.env.N8N_WEBHOOK_BASIC_AUTH || '';
  if (combined) {
    return combined.startsWith('Basic ')
      ? combined
      : `Basic ${Buffer.from(combined).toString('base64')}`;
  }
  return '';
}

const ALLOWED_PROXY_WEBHOOK_PATHS = new Set([
  '/webhook/hr-agent-analytics-live',
  '/webhook/quota-alert',
  '/webhook/tgh-software-solutions-quota-alert',
]);

function isAllowedProxyTarget(rawUrl, dbUser) {
  let parsed;
  try {
    parsed = new URL(String(rawUrl));
  } catch {
    return { allowed: false, reason: 'Invalid target URL' };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { allowed: false, reason: 'Unsupported protocol' };
  }

  const configuredFeedUrl = process.env.N8N_WEBHOOK_URL || 'https://n8n.srv1901759.hstgr.cloud/webhook/hr-agent-analytics-live';
  let allowedHost = 'n8n.srv1901759.hstgr.cloud';
  try {
    allowedHost = new URL(configuredFeedUrl).hostname.toLowerCase();
  } catch {}

  const targetHost = parsed.hostname.toLowerCase();
  if (targetHost !== allowedHost) {
    return { allowed: false, reason: 'Target host is not in allowlist' };
  }

  const pathname = parsed.pathname.replace(/\/+$/, '');
  if (ALLOWED_PROXY_WEBHOOK_PATHS.has(pathname)) {
    return { allowed: true };
  }

  // Allow Admin-only GreytHR employee directory feed
  if (pathname === '/webhook/hr-employee-directory-live' && normalizeRole(dbUser?.role) === 'admin') {
    return { allowed: true };
  }

  // Allow n8n REST API test connection only for authenticated admins
  if (pathname === '/api/v1/workflows' && normalizeRole(dbUser?.role) === 'admin') {
    return { allowed: true };
  }

  return { allowed: false, reason: 'Target path is not in allowlist' };
}

app.use('/api/proxy', async (req, res) => {
  try {
    const dbUser = await requireActiveSession(req, res);
    if (!dbUser) return;

    const targetUrl = req.query.url;
    if (!targetUrl) {
      return res.status(400).json({ error: 'Missing target url parameter' });
    }

    const check = isAllowedProxyTarget(targetUrl, dbUser);
    if (!check.allowed) {
      console.warn(`[Proxy Blocked] user=${dbUser.email} reason="${check.reason}" url="${targetUrl}"`);
      return res.status(403).json({ error: `Forbidden: ${check.reason}` });
    }

    const headers = { ...req.headers };
    delete headers.host;
    delete headers.origin;
    delete headers.referer;
    delete headers.cookie;
    delete headers['x-auth-token'];
    delete headers['content-length'];

    const basicAuth = getN8nWebhookBasicAuthHeader();
    if (basicAuth && !headers.authorization && String(targetUrl).includes('/webhook/')) {
      headers.authorization = basicAuth;
    }

    const fetchOptions = {
      method: req.method,
      headers: {
        ...headers,
        'User-Agent': 'TGH-HR-Agent-VPS-Proxy/1.0',
      },
    };

    if (req.method !== 'GET' && req.method !== 'HEAD' && req.body !== undefined) {
      fetchOptions.body = typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
    }

    const upstreamRes = await fetch(targetUrl, fetchOptions);

    // Enforce server-side per-user scoping on HR analytics logs for non-admin/non-HR users
    let parsedTargetPath = '';
    try {
      parsedTargetPath = new URL(String(targetUrl)).pathname.replace(/\/+$/, '');
    } catch {}
    const userRole = normalizeRole(dbUser.role);
    if (
      upstreamRes.ok &&
      parsedTargetPath === '/webhook/hr-agent-analytics-live' &&
      userRole !== 'admin' &&
      userRole !== 'hr'
    ) {
      const rawJson = await upstreamRes.json();
      const userEmail = String(dbUser.email || '').trim().toLowerCase();
      const filterRow = (row) => {
        if (!row || typeof row !== 'object') return false;
        const rEmail = String(row.Email || row.EMAIL || row.email || row.user_email || '').trim().toLowerCase();
        return Boolean(userEmail && rEmail && rEmail === userEmail);
      };
      const scoped = Array.isArray(rawJson) ? rawJson.filter(filterRow) : rawJson;
      return res.status(upstreamRes.status).json(scoped);
    }

    res.status(upstreamRes.status);
    const contentType = upstreamRes.headers.get('content-type');
    if (contentType) res.setHeader('Content-Type', contentType);

    const arrayBuffer = await upstreamRes.arrayBuffer();
    res.end(Buffer.from(arrayBuffer));
  } catch (error) {
    console.error('[Proxy Error]', error.message);
    res.status(502).json({ error: error.message });
  }
});

// Block direct static serving of any legacy .php files copied into dist/api/
app.use('/api', (req, res, next) => {
  if (req.path.toLowerCase().endsWith('.php')) {
    return res.status(404).json({ error: 'Not found' });
  }
  next();
});

// -----------------------------------------------------------------------------
// STATIC FILES & SPA FALLBACK (Serves React UI dist/)
// -----------------------------------------------------------------------------
const distPath = path.join(__dirname, '../dist');
app.use(express.static(distPath));

// Catch-all handler for SPA client-side routing (Universal for Express 4 & Express 5)
app.use((req, res) => {
  res.sendFile(path.join(distPath, 'index.html'));
});

// Start Server
app.listen(PORT, '0.0.0.0', async () => {
  console.log(`[App] TGH HR Agent Analytics server running on port ${PORT}`);
  await initDatabase();
  // Run server-side quota alert sweep every 2 minutes so Teams alerts fire 24/7 even when no browser UI is open
  setTimeout(() => runServerQuotaAlertSweep().catch(() => {}), 30 * 1000);
  setInterval(() => runServerQuotaAlertSweep().catch(() => {}), 2 * 60 * 1000);
});
