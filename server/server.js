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

async function requireAdmin(req, res) {
  const session = verifySessionToken(req);
  if (!session) {
    res.status(401).json({ success: false, error: 'Authentication required. Please sign in.' });
    return null;
  }
  try {
    const [rows] = await pool.query('SELECT id, email, full_name, department, role FROM user_information WHERE email = ? LIMIT 1', [session.email]);
    const dbUser = rows[0];
    if (!dbUser || dbUser.role !== 'admin') {
      res.status(403).json({ success: false, error: 'Forbidden: Administrator privileges required.' });
      return null;
    }
    return dbUser;
  } catch (err) {
    res.status(500).json({ success: false, error: 'Failed to verify administrator session.' });
    return null;
  }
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
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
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

      // Ensure `jira_ticket_sync` table exists for live Jira statuses & HR comments
      await connection.query(`
        CREATE TABLE IF NOT EXISTS \`jira_ticket_sync\` (
          \`ticket_key\` VARCHAR(50) PRIMARY KEY,
          \`status_name\` VARCHAR(100) NOT NULL DEFAULT 'Open',
          \`status_category\` VARCHAR(50) NOT NULL DEFAULT 'new',
          \`assignee_name\` VARCHAR(255) NULL,
          \`comments_json\` LONGTEXT NULL,
          \`last_comment_author\` VARCHAR(255) NULL,
          \`last_comment_text\` TEXT NULL,
          \`last_comment_at\` DATETIME NULL,
          \`source\` VARCHAR(50) DEFAULT 'jira_api',
          \`updated_at\` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
      `);

      // Ensure `quota_settings` table exists automatically
      await connection.query(`
        CREATE TABLE IF NOT EXISTS \`quota_settings\` (
          \`id\` INT PRIMARY KEY DEFAULT 1,
          \`daily_message_limit\` INT DEFAULT 5,
          \`daily_token_limit\` INT DEFAULT 25000,
          \`alert_interval_hours\` INT DEFAULT 6,
          \`teams_webhook_url\` VARCHAR(500) DEFAULT 'https://n8n.srv1901759.hstgr.cloud/webhook/quota-alert',
          \`resets_json\` TEXT NULL,
          \`global_reset_at\` VARCHAR(50) NULL,
          \`updated_at\` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
      `);

      await connection.query(`
        INSERT INTO \`quota_settings\` (\`id\`, \`daily_message_limit\`, \`daily_token_limit\`, \`alert_interval_hours\`, \`teams_webhook_url\`, \`resets_json\`)
        VALUES (1, 5, 25000, 6, 'https://n8n.srv1901759.hstgr.cloud/webhook/quota-alert', '{}')
        ON DUPLICATE KEY UPDATE \`daily_message_limit\` = VALUES(\`daily_message_limit\`);
      `);
      console.log('[DB] Table `quota_settings` verified and ready.');

      // Automatically upgrade cbala@techygeekhub.com to admin role
      await connection.query(`
        UPDATE user_information SET role = 'admin' WHERE email = 'cbala@techygeekhub.com' OR email LIKE 'cherukuri%';
      `);
      console.log('[DB] Verified admin role for Cherukuri Bala Rama Krishna.');

      // Auto-seed default accounts if table is empty
      const [countRows] = await connection.query('SELECT COUNT(*) as total FROM user_information');
      if (countRows[0].total === 0) {
        const defaultHash = '$2b$10$P0SrIvmdY5wHRDHraHM4iOHIfFV94iuXLBp/YhLulxdm/LiAXnH2m'; // 'Password123!'
        await connection.query(`
          INSERT INTO user_information (email, full_name, department, password_hash, role)
          VALUES 
            ('admin@techygeekhub.com', 'HR Administrator', 'Human Resources (HR)', ?, 'admin'),
            ('cbala@techygeekhub.com', 'Cherukuri Bala Rama Krishna', 'Engineering & IT', ?, 'admin'),
            ('demo@techygeekhub.com', 'TechyGeekHub Demo', 'Engineering & IT', ?, 'employee')
        `, [defaultHash, defaultHash, defaultHash]);
        console.log('[DB] Pre-seeded default accounts: admin, cbala, and demo.');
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
  // 1. SEND 6-DIGIT OTP (Restricted to Provisioned Accounts)
  // -------------------------------------------------------------
  if (action === 'send-otp') {
    if (!email) {
      return res.status(400).json({ success: false, error: 'Corporate email is required.' });
    }

    try {
      const [rows] = await pool.query('SELECT id, full_name, email, role FROM user_information WHERE email = ? LIMIT 1', [email]);
      if (rows.length === 0) {
        return res.status(404).json({
          success: false,
          error: `Access Denied: Account not found for ${email}. Access is strictly restricted to employees provisioned by an Administrator in the Admin Portal.`
        });
      }

      const user = rows[0];
      const otp = String(Math.floor(100000 + Math.random() * 900000));

      // Save OTP to DB with 10-minute expiry
      await pool.query(
        'UPDATE user_information SET otp_code = ?, otp_expires_at = DATE_ADD(NOW(), INTERVAL 10 MINUTE) WHERE id = ?',
        [otp, user.id]
      );

      // Send OTP via unified n8n email-service webhook
      const n8nWebhookBase = process.env.N8N_EMAIL_SERVICE_WEBHOOK_URL || 'https://n8n.srv1901759.hstgr.cloud/webhook/email-service';
      const n8nWebhook = `${n8nWebhookBase}?action=send_otp&type=send_otp`;
      try {
        await fetch(n8nWebhook, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'send_otp',
            type: 'send_otp',
            event: 'SEND_OTP',
            username: email,
            email,
            name: user.full_name,
            fullName: user.full_name,
            full_name: user.full_name,
            role: user.role,
            otp,
            expiresInMinutes: 10,
            timestamp: new Date().toISOString()
          })
        });
        console.log(`[n8n Webhook OTP] Dispatched code to email-service for ${email}`);
      } catch (webhookErr) {
        // Fallback to SMTP
        try {
          await sendTemporaryPasswordEmail(email, otp);
        } catch (mailErr) {
          console.error('[SMTP OTP Error]', mailErr.message);
        }
      }

      console.log(`[OTP] Generated 6-digit code for ${email}: ${otp}`);

      return res.json({
        success: true,
        message: `A 6-digit verification code has been dispatched to ${email}.`,
        email
      });
    } catch (err) {
      console.error('[Auth Error Send OTP]', err);
      return res.status(500).json({ success: false, error: 'Failed to process OTP: ' + err.message });
    }
  }

  // -------------------------------------------------------------
  // 2. VERIFY 6-DIGIT OTP
  // -------------------------------------------------------------
  if (action === 'verify-otp') {
    const otp = (req.body.otp || '').trim();
    if (!email || !otp) {
      return res.status(400).json({ success: false, error: 'Email and 6-digit OTP code are required.' });
    }

    try {
      const [rows] = await pool.query(
        'SELECT id, email, full_name, department, role, otp_code, otp_expires_at FROM user_information WHERE email = ? LIMIT 1',
        [email]
      );

      if (rows.length === 0) {
        return res.status(404).json({ success: false, error: 'User account not found.' });
      }

      const user = rows[0];
      if (!user.otp_code || user.otp_code !== otp) {
        return res.status(400).json({ success: false, error: 'Invalid or incorrect 6-digit OTP code.' });
      }

      if (new Date() > new Date(user.otp_expires_at)) {
        return res.status(400).json({ success: false, error: 'OTP code has expired. Please request a new code.' });
      }

      // Valid OTP: Clear OTP and update last_login
      await pool.query('UPDATE user_information SET otp_code = NULL, otp_expires_at = NULL, last_login = NOW() WHERE id = ?', [user.id]);

      const token = signSessionToken(user);

      return res.json({
        success: true,
        message: 'Verification successful',
        user: {
          id: String(user.id),
          email: user.email,
          full_name: user.full_name,
          department: user.department,
          role: user.role || 'technical',
          last_login: new Date().toISOString(),
        },
        token,
      });
    } catch (err) {
      console.error('[Auth Error Verify OTP]', err);
      return res.status(500).json({ success: false, error: 'Verification failed: ' + err.message });
    }
  }

  // -------------------------------------------------------------
  // 2B. VERIFY ACTIVE SESSION TOKEN
  // -------------------------------------------------------------
  if (action === 'verify-session') {
    const session = verifySessionToken(req);
    if (!session) {
      return res.status(401).json({ success: false, error: 'Session expired or invalid.' });
    }
    try {
      const [rows] = await pool.query(
        'SELECT id, email, full_name, department, role, last_login FROM user_information WHERE email = ? LIMIT 1',
        [session.email]
      );
      if (rows.length === 0) {
        return res.status(401).json({ success: false, error: 'Account no longer exists.' });
      }
      const dbUser = rows[0];
      return res.json({
        success: true,
        user: {
          id: String(dbUser.id),
          email: dbUser.email,
          full_name: dbUser.full_name,
          department: dbUser.department,
          role: dbUser.role || 'technical',
          last_login: dbUser.last_login,
        },
      });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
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

        if (rawRole && rawRole !== 'admin' && rawRole !== 'hr' && rawRole !== 'technical') {
          failed.push({ email: cleanEmail, full_name: fullName, error: `Invalid role "${rawRole}".` });
          continue;
        }

        const role = normalizeRole(rawRole);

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

  // SIGNUP
  if (action === 'signup') {
    const fullName = (body.fullName || body.full_name || query.fullName || query.full_name || '').trim();
    const department = (body.department || query.department || 'Human Resources (HR)').trim();

    if (!email || !password || !fullName) {
      return res.status(400).json({ success: false, error: 'Please complete all required fields.' });
    }

    if (password.length < 6) {
      return res.status(400).json({ success: false, error: 'Password must be at least 6 characters long.' });
    }

    try {
      const [existing] = await pool.query('SELECT id FROM user_information WHERE email = ? LIMIT 1', [email]);
      if (existing.length > 0) {
        return res.status(409).json({ success: false, error: 'An account with this email already exists. Please sign in instead.' });
      }

      // Hash password using Bcrypt (cost 10)
      const passwordHash = await bcrypt.hash(password, 10);

      const [result] = await pool.query(
        'INSERT INTO user_information (email, full_name, department, password_hash, created_at, updated_at, last_login) VALUES (?, ?, ?, ?, NOW(), NOW(), NOW())',
        [email, fullName, department, passwordHash]
      );

      const user = {
        id: String(result.insertId),
        email,
        full_name: fullName,
        department,
        created_at: new Date().toISOString(),
        last_login: new Date().toISOString(),
      };

      const token = `vps_token_${result.insertId}_${Date.now()}`;

      return res.json({
        success: true,
        message: 'Registration successful! Saved to Hostinger VPS database.',
        user,
        token,
      });
    } catch (err) {
      console.error('[Auth Error Signup]', err);
      return res.status(500).json({ success: false, error: 'Failed to create user account: ' + err.message });
    }
  }

  // LOGIN
  if (action === 'login') {
    if (!email || !password) {
      return res.status(400).json({ success: false, error: 'Please enter both your work email and password.' });
    }

    try {
      const [rows] = await pool.query('SELECT id, email, full_name, department, role, password_hash, must_reset_password FROM user_information WHERE email = ? LIMIT 1', [email]);
      if (rows.length === 0) {
        return res.status(401).json({ success: false, error: 'Invalid email or password. Please verify your credentials or sign up.' });
      }

      const user = rows[0];
      const match = await bcrypt.compare(password, user.password_hash);
      if (!match) {
        return res.status(401).json({ success: false, error: 'Invalid email or password. Please verify your credentials.' });
      }

      // Update last_login
      await pool.query('UPDATE user_information SET last_login = NOW() WHERE id = ?', [user.id]);

      const token = signSessionToken(user);

      return res.json({
        success: true,
        message: 'Login successful',
        user: {
          id: String(user.id),
          email: user.email,
          full_name: user.full_name,
          department: user.department,
          role: user.role || 'technical',
          last_login: new Date().toISOString(),
          must_reset_password: Boolean(user.must_reset_password),
        },
        token,
      });
    } catch (err) {
      console.error('[Auth Error Login]', err);
      return res.status(500).json({ success: false, error: 'Authentication failed: ' + err.message });
    }
  }

  // FORGOT PASSWORD / ISSUE TEMPORARY PASSWORD
  if (action === 'forgot-password' || action === 'reset-password') {
    if (!email) {
      return res.status(400).json({ success: false, error: 'Work email is required.' });
    }

    try {
      const [rows] = await pool.query('SELECT id, full_name FROM user_information WHERE email = ? LIMIT 1', [email]);
      if (rows.length === 0) {
        // Return generic message so email enumeration is mitigated, but in dev provide clear status
        return res.status(404).json({ success: false, error: 'No account found with this corporate email. Please check the spelling or sign up.' });
      }

      const tempPassword = 'TGH-' + Math.floor(100000 + Math.random() * 900000);
      const passwordHash = await bcrypt.hash(tempPassword, 10);

      // Save temporary password with must_reset_password = 1
      await pool.query(
        'UPDATE user_information SET password_hash = ?, must_reset_password = 1, updated_at = NOW() WHERE email = ?',
        [passwordHash, email]
      );

      // Send temporary password to employee's email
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
      return res.status(500).json({ success: false, error: 'Failed to process temporary password: ' + err.message });
    }
  }

  // CHANGE / SET NEW PASSWORD
  if (action === 'change-password') {
    const newPassword = body.newPassword || body.password || query.newPassword || query.password;
    if (!email || !newPassword) {
      return res.status(400).json({ success: false, error: 'Email and new password are required.' });
    }

    if (newPassword.length < 6) {
      return res.status(400).json({ success: false, error: 'New password must be at least 6 characters long.' });
    }

    try {
      const passwordHash = await bcrypt.hash(newPassword, 10);
      await pool.query(
        'UPDATE user_information SET password_hash = ?, must_reset_password = 0, updated_at = NOW() WHERE email = ?',
        [passwordHash, email]
      );

      return res.json({
        success: true,
        message: 'Your password has been successfully updated and saved in the database!',
        user: {
          email,
          must_reset_password: false,
        },
      });
    } catch (err) {
      console.error('[Auth Error Change Password]', err);
      return res.status(500).json({ success: false, error: 'Failed to update password: ' + err.message });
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
// QUOTA CONTROLLER (Pre-Flight Gate for n8n & Admin Portal)
// -----------------------------------------------------------------------------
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
           VALUES (1, 5, 25000, 6, 'https://n8n.srv1901759.hstgr.cloud/webhook/quota-alert', '{}')`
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
      teams_webhook_url: 'https://n8n.srv1901759.hstgr.cloud/webhook/quota-alert',
      resets_json: '{}',
      global_reset_at: null,
    };

    const resets = JSON.parse(settings.resets_json || '{}');
    const msgLimit = Number(settings.daily_message_limit) || 5;
    const tknLimit = Number(settings.daily_token_limit) || 25000;

    const userParam = (req.query.user || req.body?.user || '').trim().replace(/^["']|["']$/g, '');
    const emailParam = (req.query.email || req.body?.email || '').trim().replace(/^["']|["']$/g, '');

    // Return general config/token limits ONLY when no specific user is passed
    if (!userParam && !emailParam && (action === 'get-config' || action === 'config' || action === 'tokens' || action === 'get-tokens' || action === 'limits')) {
      return res.json({
        success: true,
        dailyTokenLimit: tknLimit,
        dailyMessageLimit: msgLimit,
        alertIntervalHours: settings.alert_interval_hours || 6,
        teamsWebhookUrl: settings.teams_webhook_url,
        config: {
          dailyMessageLimit: msgLimit,
          dailyTokenLimit: tknLimit,
          alertIntervalHours: settings.alert_interval_hours || 6,
          teamsWebhookUrl: settings.teams_webhook_url,
          resets,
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
      const resetKey = empEmail || empName.toLowerCase();
      if (resetKey) {
        if (empEmail && empName && resets[empName.toLowerCase()]) {
          delete resets[empName.toLowerCase()];
        }
        resets[resetKey] = {
          employeeName: empName,
          employeeEmail: empEmail,
          resetAt: new Date().toISOString(),
          timestamp: Date.now(),
        };
        await pool.query('UPDATE quota_settings SET resets_json = ? WHERE id = 1', [JSON.stringify(resets)]);
      }
      return res.json({ success: true, message: `Quota for ${empName || empEmail} reset to 0 in database` });
    }

    if (action === 'reset-all') {
      const now = new Date().toISOString();
      await pool.query('UPDATE quota_settings SET resets_json = "{}", global_reset_at = ? WHERE id = 1', [now]);
      return res.json({ success: true, message: 'All quotas reset to 0 in database' });
    }

    // User Telemetry & Pre-flight Gate Check (Supports action=check, tokens, get-tokens, usage, or any query with user/email)
    if (action === 'check' || action === 'tokens' || action === 'get-tokens' || action === 'usage' || userParam || emailParam) {
      if (!userParam && !emailParam) {
        return res.status(400).json({ allowed: true, error: 'User identifier required (pass ?user=name or ?email=email)' });
      }

      // Fetch live audit logs from n8n webhook
      let logs = [];
      try {
        const feedRes = await fetch('https://n8n.srv1901759.hstgr.cloud/webhook/hr-agent-analytics-live');
        if (feedRes.ok) logs = await feedRes.json();
      } catch (e) {}

      const targetName = userParam.toLowerCase();
      const targetEmail = emailParam.toLowerCase();

      // Compute today's start in IST (Asia/Kolkata, UTC+5:30) to exactly match India business hours and browser UI
      let todayStartTime = 0;
      try {
        const formatter = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' });
        const todayDateStr = formatter.format(new Date());
        todayStartTime = new Date(`${todayDateStr}T00:00:00+05:30`).getTime();
      } catch (e) {
        const fallback = new Date();
        fallback.setHours(0, 0, 0, 0);
        todayStartTime = fallback.getTime();
      }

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

      // Find user-specific reset timestamp if any:
      // 1. Exact email match (when both sides have email)
      // 2. Exact full name match (works even when Teams bot only passes ?user=Name without ?email=)
      // 3. Strong multi-word overlap (>= 2 distinct 3+ letter words) for inverted name orders, avoiding 1-word collisions
      let empResetTime = 0;
      const targetWords = targetName ? targetName.split(/\s+/).filter(w => w.length >= 3) : [];
      for (const [key, resetObj] of Object.entries(resets || {})) {
        const k = key.toLowerCase();
        const rEmail = String(resetObj?.employeeEmail || resetObj?.email || '').trim().toLowerCase();
        const rName = String(resetObj?.employeeName || (k.includes('@') ? '' : k)).trim().toLowerCase();

        const isEmailMatch = Boolean(targetEmail && ((rEmail && rEmail === targetEmail) || k === targetEmail));
        const isExactNameMatch = Boolean(targetName && rName && rName === targetName);

        let isMultiWordNameMatch = false;
        if (!isEmailMatch && !isExactNameMatch && targetWords.length >= 2 && rName) {
          const rWords = rName.split(/\s+/).filter(w => w.length >= 3);
          const overlapCount = targetWords.filter(w => rWords.includes(w)).length;
          if (overlapCount >= 2) {
            isMultiWordNameMatch = true;
          }
        }

        if (isEmailMatch || ( (!targetEmail || !rEmail || rEmail === targetEmail) && (isExactNameMatch || isMultiWordNameMatch) )) {
          const t = resetObj.timestamp || (resetObj.resetAt ? new Date(resetObj.resetAt).getTime() : 0);
          if (t > empResetTime) empResetTime = t;
        }
      }
      const globalResetTime = settings.global_reset_at ? new Date(settings.global_reset_at).getTime() : 0;

      (logs || []).forEach(log => {
        const logName = String(log.NAME || log.name || log.EmployeeName || '').toLowerCase();
        const logEmail = String(log.EMAIL || log.email || '').toLowerCase();
        const matches = (targetName && checkFuzzyMatch(targetName, logName)) ||
                        (targetEmail && (logEmail === targetEmail || logEmail.includes(targetEmail) || targetEmail.includes(logEmail)));

        if (matches) {
          const logTime = log.createdAt ? new Date(log.createdAt).getTime() : Date.now();
          if (logTime >= todayStartTime) {
            if (globalResetTime && logTime <= globalResetTime) return;
            if (empResetTime && logTime <= empResetTime) return;

            todayQueries++;
            const pt = Number(log.PROMPT_TOKENS || log.promptTokens || 0);
            const ct = Number(log.COMPLETION_TOKENS || log.completionTokens || 0);
            const tt = Number(log.TOTAL_TOKENS || log.totalTokens || (pt + ct));
            todayTokens += tt;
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
// JIRA LIVE TICKET STATUSES & COMMENTS SYNC (Admin & HR Only + Jira Webhook)
// -----------------------------------------------------------------------------
function extractJiraText(node) {
  if (!node) return '';
  if (typeof node === 'string') return node.trim();
  if (Array.isArray(node)) return node.map(extractJiraText).filter(Boolean).join(' ').trim();
  if (typeof node === 'object') {
    if (typeof node.text === 'string') return node.text;
    if (Array.isArray(node.content)) {
      const parts = node.content.map(extractJiraText).filter(Boolean);
      const joiner = node.type === 'doc' || node.type === 'paragraph' ? '\n' : ' ';
      return parts.join(joiner).trim();
    }
  }
  return '';
}

function normalizeJiraComments(rawComments = []) {
  return (rawComments || [])
    .map((c) => ({
      id: String(c?.id || ''),
      author: c?.author?.displayName || c?.author?.emailAddress || c?.updateAuthor?.displayName || 'HR Team',
      body: extractJiraText(c?.body),
      created: c?.created || c?.updated || null,
    }))
    .filter((c) => c.body);
}

async function upsertJiraTicketSync(ticketKey, data = {}) {
  if (!pool || !ticketKey) return;
  const key = String(ticketKey).trim().toUpperCase();
  const statusName = String(data.name || 'Open').slice(0, 100);
  const statusCategory = String(data.category || 'new').slice(0, 50);
  const assigneeName = data.assignee ? String(data.assignee).slice(0, 255) : null;
  const comments = Array.isArray(data.comments) ? data.comments : [];
  const lastComment = comments.length > 0 ? comments[comments.length - 1] : null;
  const lastAuthor = lastComment?.author ? String(lastComment.author).slice(0, 255) : null;
  const lastText = lastComment?.body ? String(lastComment.body).slice(0, 2000) : null;
  const lastAt = lastComment?.created ? new Date(lastComment.created) : null;
  const validLastAt = lastAt && !Number.isNaN(lastAt.getTime()) ? lastAt : null;

  await pool.query(
    `INSERT INTO jira_ticket_sync
      (ticket_key, status_name, status_category, assignee_name, comments_json, last_comment_author, last_comment_text, last_comment_at, source, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())
     ON DUPLICATE KEY UPDATE
      status_name = VALUES(status_name),
      status_category = VALUES(status_category),
      assignee_name = COALESCE(VALUES(assignee_name), assignee_name),
      comments_json = IF(VALUES(comments_json) IS NOT NULL AND VALUES(comments_json) != '[]', VALUES(comments_json), comments_json),
      last_comment_author = COALESCE(VALUES(last_comment_author), last_comment_author),
      last_comment_text = COALESCE(VALUES(last_comment_text), last_comment_text),
      last_comment_at = COALESCE(VALUES(last_comment_at), last_comment_at),
      source = VALUES(source),
      updated_at = NOW()`,
    [
      key,
      statusName,
      statusCategory,
      assigneeName,
      JSON.stringify(comments),
      lastAuthor,
      lastText,
      validLastAt,
      String(data.source || 'jira_api').slice(0, 50),
    ]
  );
}

app.get('/api/jira/statuses', async (req, res) => {
  const session = verifySessionToken(req);
  if (!session) {
    return res.status(401).json({ success: false, error: 'Authentication required.' });
  }
  if (session.role !== 'admin' && session.role !== 'hr') {
    return res.status(403).json({ success: false, error: 'Admin or HR access required.' });
  }

  const rawKeys = String(req.query.keys || '').trim();
  const keys = rawKeys
    .split(',')
    .map((k) => k.trim().toUpperCase())
    .filter((k) => /^[A-Z][A-Z0-9]+-\d+$/.test(k))
    .slice(0, 100);

  const jiraBaseUrl = String(process.env.JIRA_BASE_URL || 'https://ram25tgh.atlassian.net').replace(/\/+$/, '');
  const jiraEmail = String(process.env.JIRA_EMAIL || '').trim();
  const jiraToken = String(process.env.JIRA_API_TOKEN || '').trim();
  const configured = Boolean(jiraEmail && jiraToken);

  if (keys.length === 0) {
    return res.json({ success: true, configured, statuses: {} });
  }

  // 1. Load any persisted statuses & comments from MySQL (including Jira webhook updates)
  const statuses = {};
  if (pool) {
    try {
      const [rows] = await pool.query(
        'SELECT ticket_key, status_name, status_category, assignee_name, comments_json, last_comment_author, last_comment_text, last_comment_at, updated_at FROM jira_ticket_sync WHERE ticket_key IN (?)',
        [keys]
      );
      for (const r of rows) {
        let parsedComments = [];
        try {
          parsedComments = r.comments_json ? JSON.parse(r.comments_json) : [];
        } catch {}
        statuses[r.ticket_key] = {
          name: r.status_name || 'Open',
          category: r.status_category || 'new',
          assignee: r.assignee_name || null,
          comments: parsedComments,
          lastComment: r.last_comment_text
            ? {
                author: r.last_comment_author || 'HR Team',
                body: r.last_comment_text,
                created: r.last_comment_at || r.updated_at,
              }
            : parsedComments[parsedComments.length - 1] || null,
          updatedAt: r.updated_at,
        };
      }
    } catch {}
  }

  if (!configured) {
    return res.json({ success: true, configured: false, statuses });
  }

  // 2. Fetch live status + comments from Jira Cloud REST API and persist to MySQL
  try {
    const authHeader = `Basic ${Buffer.from(`${jiraEmail}:${jiraToken}`).toString('base64')}`;
    const jql = `key in (${keys.join(',')})`;
    const jiraUrl = `${jiraBaseUrl}/rest/api/3/search/jql?jql=${encodeURIComponent(jql)}&fields=status,comment,assignee,updated&maxResults=${keys.length}`;
    const upstream = await fetch(jiraUrl, {
      method: 'GET',
      headers: {
        Authorization: authHeader,
        Accept: 'application/json',
      },
    });

    if (!upstream.ok) {
      return res.json({ success: false, configured: true, statuses, error: `Jira API returned HTTP ${upstream.status}` });
    }

    const data = await upstream.json();
    for (const issue of data.issues || []) {
      if (!issue?.key || !issue?.fields?.status) continue;
      const comments = normalizeJiraComments(issue.fields.comment?.comments || []);
      const entry = {
        name: issue.fields.status.name || 'Open',
        category: issue.fields.status.statusCategory?.key || 'new',
        assignee: issue.fields.assignee?.displayName || null,
        comments,
        lastComment: comments.length > 0 ? comments[comments.length - 1] : null,
        updatedAt: issue.fields.updated || new Date().toISOString(),
        source: 'jira_api',
      };
      statuses[issue.key] = entry;
      await upsertJiraTicketSync(issue.key, entry).catch(() => {});
    }
    return res.json({ success: true, configured: true, statuses });
  } catch (err) {
    return res.json({ success: false, configured: true, statuses, error: err.message });
  }
});

// Real-time Jira Webhook endpoint (receives issue status & comment updates from Jira Cloud)
app.post('/api/jira/webhook', async (req, res) => {
  const expectedSecret = String(process.env.JIRA_WEBHOOK_SECRET || '').trim();
  if (expectedSecret) {
    const provided = String(req.query.secret || req.headers['x-jira-webhook-secret'] || '').trim();
    const a = Buffer.from(provided);
    const b = Buffer.from(expectedSecret);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return res.status(401).json({ success: false, error: 'Invalid Jira webhook secret.' });
    }
  }

  try {
    const payload = req.body || {};
    const issue = payload.issue || {};
    const key = String(issue.key || '').trim().toUpperCase();
    if (!key) {
      return res.status(400).json({ success: false, error: 'Missing issue.key in Jira webhook payload.' });
    }

    // Load existing comments so single-comment webhooks append cleanly
    let existingComments = [];
    let existingStatus = { name: 'Open', category: 'new', assignee: null };
    if (pool) {
      const [rows] = await pool.query(
        'SELECT status_name, status_category, assignee_name, comments_json FROM jira_ticket_sync WHERE ticket_key = ? LIMIT 1',
        [key]
      );
      if (rows.length > 0) {
        existingStatus = {
          name: rows[0].status_name || 'Open',
          category: rows[0].status_category || 'new',
          assignee: rows[0].assignee_name || null,
        };
        try {
          existingComments = rows[0].comments_json ? JSON.parse(rows[0].comments_json) : [];
        } catch {}
      }
    }

    const fieldsComments = normalizeJiraComments(issue.fields?.comment?.comments || []);
    let mergedComments = fieldsComments.length > 0 ? fieldsComments : existingComments;

    if (payload.comment) {
      const incoming = normalizeJiraComments([payload.comment])[0];
      if (incoming) {
        const idx = mergedComments.findIndex((c) => c.id && c.id === incoming.id);
        if (idx >= 0) mergedComments[idx] = incoming;
        else mergedComments = [...mergedComments, incoming];
      }
    }

    await upsertJiraTicketSync(key, {
      name: issue.fields?.status?.name || existingStatus.name,
      category: issue.fields?.status?.statusCategory?.key || existingStatus.category,
      assignee: issue.fields?.assignee?.displayName || existingStatus.assignee,
      comments: mergedComments,
      source: 'jira_webhook',
    });

    return res.json({ success: true, ticketKey: key, syncedComments: mergedComments.length });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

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

app.use('/api/proxy', async (req, res) => {
  try {
    const targetUrl = req.query.url;
    if (!targetUrl) {
      return res.status(400).json({ error: 'Missing target url parameter' });
    }

    const headers = { ...req.headers };
    delete headers.host;
    delete headers.origin;
    delete headers.referer;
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
});
