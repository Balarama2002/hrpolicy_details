import express from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import mysql from 'mysql2/promise';
import bcrypt from 'bcryptjs';
import dotenv from 'dotenv';
import nodemailer from 'nodemailer';
import {
  ensureTenantFolder,
  createTenantCredential,
  updateTenantCredential,
  verifyConnectorCredentials,
  cloneTemplateWorkflowForTenant,
  deployTenantWorkflows,
  deleteTenantCredential,
  buildTenantResourceName,
  resolveN8nCredentialType,
  isN8nApiConfigured,
  buildGoogleOAuthUrl,
  exchangeAndVerifyGoogleOAuth,
  buildMicrosoftOAuthUrl,
  exchangeAndVerifyMicrosoftOAuth,
  renderOAuthPopupResultHtml,
  browseConnectorFiles,
  browseSlackChannels,
  syncSelectedFilesToPinecone,
  runTenantSandboxQuery,
  applyTenantModelFallback,
  generatePolicyGapDraft,
  publishPolicyDraftToConnector,
} from './services/n8nConnectorProvisioner.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;
const COMPANY_DOMAIN = process.env.COMPANY_DOMAIN || '@techygeekhub.com';
const N8N_EMAIL_SERVICE_URL = process.env.N8N_EMAIL_SERVICE_WEBHOOK_URL || 'https://n8n.srv1901759.hstgr.cloud/webhook/email-service';
const pendingGoogleOAuth = new Map();
const pendingMicrosoftOAuth = new Map();
const userCreatedWebhookCooldown = new Map();

/**
 * Dispatches user lifecycle & email events to the unified n8n email-service webhook.
 */
function getEmailWebhookHeaders() {
  const headers = { 'Content-Type': 'application/json' };
  const u = process.env.N8N_WEBHOOK_BASIC_USER || process.env.N8N_EMAIL_BASIC_USER || '';
  const p = process.env.N8N_WEBHOOK_BASIC_PASS || process.env.N8N_EMAIL_BASIC_PASS || '';
  if (u && p) {
    headers.Authorization = `Basic ${Buffer.from(`${u}:${p}`).toString('base64')}`;
  }
  return headers;
}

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
      headers: getEmailWebhookHeaders(),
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

// Middleware
app.set('trust proxy', 1);
const corsAllowedList = String(process.env.CORS_ALLOWED_ORIGINS || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
app.use(
  cors({
    origin: corsAllowedList.length > 0 ? corsAllowedList : true,
    credentials: true,
  })
);
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// MySQL Configuration (supports Amazon RDS SSL via DB_SSL=true)
const dbConfig = {
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '3306', 10),
  user: process.env.DB_USER || 'tgh_user',
  password: process.env.DB_PASSWORD || 'TghUserPass2026!',
  database: process.env.DB_NAME || 'hr_analytics',
  ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : undefined,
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
      try {
        await connection.query('ALTER TABLE `user_information` ADD COLUMN `tenant_id` INT DEFAULT 1');
      } catch (e) {}

      console.log('[DB] Table `user_information` verified and ready.');

      // Ensure `tenants` table exists for Multi-Tenant Customer Onboarding
      await connection.query(`
        CREATE TABLE IF NOT EXISTS \`tenants\` (
          \`id\` INT AUTO_INCREMENT PRIMARY KEY,
          \`tenant_key\` VARCHAR(64) NOT NULL UNIQUE,
          \`company_name\` VARCHAR(255) NOT NULL,
          \`allowed_domain\` VARCHAR(120) NOT NULL,
          \`primary_contact_name\` VARCHAR(255) NULL,
          \`primary_contact_email\` VARCHAR(255) NULL,
          \`industry\` VARCHAR(120) DEFAULT 'Technology',
          \`plan_tier\` VARCHAR(50) DEFAULT 'enterprise',
          \`pinecone_namespace\` VARCHAR(100) NOT NULL,
          \`n8n_folder_id\` VARCHAR(64) NULL,
          \`status\` VARCHAR(32) DEFAULT 'active',
          \`created_at\` DATETIME DEFAULT CURRENT_TIMESTAMP,
          \`updated_at\` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          INDEX \`idx_tenant_domain\` (\`allowed_domain\`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
      `);

      await connection.query(`
        INSERT IGNORE INTO \`tenants\` (\`id\`, \`tenant_key\`, \`company_name\`, \`allowed_domain\`, \`primary_contact_name\`, \`primary_contact_email\`, \`industry\`, \`plan_tier\`, \`pinecone_namespace\`, \`status\`)
        VALUES (1, 'techygeekhub', 'TechyGeekHub', '@techygeekhub.com', 'Cherukuri Bala Rama Krishna', 'cbala@techygeekhub.com', 'Software & AI Consulting', 'enterprise', 'tenant_techygeekhub', 'active');
      `);
      // Migration: Drop UNIQUE constraint on allowed_domain so @techygeekhub.com can host multiple tenants (enforced in app logic for others)
      try {
        await connection.query('ALTER TABLE `tenants` DROP INDEX `allowed_domain`');
      } catch (e) {}
      for (const colDef of [
        'ADD COLUMN `logo_url` MEDIUMTEXT NULL',
        'ADD COLUMN `bot_display_name` VARCHAR(255) NULL',
        'ADD COLUMN `welcome_message` TEXT NULL',
        'ADD COLUMN `monthly_token_budget` BIGINT DEFAULT 5000000',
        'ADD COLUMN `monthly_dollar_budget` DECIMAL(10,2) DEFAULT 50.00',
        "ADD COLUMN `primary_model` VARCHAR(120) DEFAULT 'models/gemini-2.5-pro'",
        'ADD COLUMN `use_primary_as_fallback` TINYINT(1) DEFAULT 0',
        "ADD COLUMN `fallback_model` VARCHAR(120) DEFAULT 'models/gemini-2.5-flash'",
        'ADD COLUMN `stakeholder_emails` TEXT NULL',
        'ADD COLUMN `budget_alert_80_sent_month` VARCHAR(10) NULL',
        'ADD COLUMN `budget_alert_100_sent_month` VARCHAR(10) NULL',
        'ADD COLUMN `fallback_active` TINYINT(1) DEFAULT 0',
      ]) {
        try {
          await connection.query(`ALTER TABLE \`tenants\` ${colDef}`);
        } catch (e) {}
      }

      console.log('[DB] Table `tenants` verified and ready.');

      // Ensure `connector_configs` table exists for per-tenant Connectors, Channels, Vector DB & LLM configs
      await connection.query(`
        CREATE TABLE IF NOT EXISTS \`connector_configs\` (
          \`id\` INT AUTO_INCREMENT PRIMARY KEY,
          \`tenant_id\` INT NOT NULL DEFAULT 1,
          \`category\` VARCHAR(50) NOT NULL,
          \`provider\` VARCHAR(64) NOT NULL,
          \`credential_name\` VARCHAR(255) NOT NULL,
          \`auth_mode\` VARCHAR(50) DEFAULT 'api_key',
          \`target_resource\` VARCHAR(255) NULL,
          \`config_summary\` VARCHAR(255) NULL,
          \`n8n_credential_id\` VARCHAR(64) NULL,
          \`n8n_folder_id\` VARCHAR(64) NULL,
          \`n8n_workflow_id\` VARCHAR(64) NULL,
          \`status\` VARCHAR(32) DEFAULT 'connected',
          \`last_synced_at\` DATETIME NULL,
          \`created_at\` DATETIME DEFAULT CURRENT_TIMESTAMP,
          \`updated_at\` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          INDEX \`idx_conn_tenant\` (\`tenant_id\`, \`category\`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
      `);
      console.log('[DB] Table `connector_configs` verified and ready.');

      // Ensure `admin_audit_logs` table exists for Admin & Config Audit Trail
      await connection.query(`
        CREATE TABLE IF NOT EXISTS \`admin_audit_logs\` (
          \`id\` BIGINT AUTO_INCREMENT PRIMARY KEY,
          \`tenant_id\` INT NOT NULL DEFAULT 1,
          \`actor_email\` VARCHAR(255) NOT NULL,
          \`actor_name\` VARCHAR(255) NULL,
          \`action_type\` VARCHAR(100) NOT NULL,
          \`target_resource\` VARCHAR(255) NULL,
          \`before_value\` TEXT NULL,
          \`after_value\` TEXT NULL,
          \`ip_address\` VARCHAR(64) NULL,
          \`created_at\` DATETIME DEFAULT CURRENT_TIMESTAMP,
          INDEX \`idx_admin_audit_tenant\` (\`tenant_id\`, \`created_at\`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
      `);
      console.log('[DB] Table `admin_audit_logs` verified and ready.');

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
      try {
        await connection.query('ALTER TABLE `quota_settings` ADD COLUMN `alerts_sent_json` LONGTEXT NULL');
      } catch (e) {}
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

// Validation & Multi-Tenant Helpers
function isValidCompanyEmail(email) {
  if (!email || typeof email !== 'string') return false;
  return email.trim().toLowerCase().endsWith(COMPANY_DOMAIN);
}

function normalizeDomain(rawDomain) {
  const clean = (rawDomain || '').trim().toLowerCase().replace(/^https?:\/\//, '').split('/')[0];
  if (!clean) return '';
  return clean.startsWith('@') ? clean : `@${clean}`;
}

function toTenantKey(companyName) {
  return (companyName || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48) || `tenant_${Date.now()}`;
}

async function resolveTenantForEmail(email) {
  const cleanEmail = (email || '').trim().toLowerCase();
  if (!cleanEmail.includes('@')) return null;
  const emailDomain = `@${cleanEmail.split('@')[1]}`;
  if (pool) {
    try {
      const [rows] = await pool.query(
        'SELECT * FROM tenants WHERE LOWER(allowed_domain) = ? AND status = "active" LIMIT 1',
        [emailDomain]
      );
      if (rows.length > 0) return rows[0];
    } catch (e) {}
  }
  if (cleanEmail.endsWith(COMPANY_DOMAIN)) {
    return { id: 1, tenant_key: 'techygeekhub', company_name: 'TechyGeekHub', allowed_domain: COMPANY_DOMAIN, pinecone_namespace: 'tenant_techygeekhub' };
  }
  return null;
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

    if (!pool) {
      return res.status(503).json({ success: false, error: 'Database service is initializing. Please retry in a few seconds.' });
    }

    // Multi-tenant domain validation check (skip for tenant management endpoints)
    const tenantMgmtActions = new Set([
      'list-tenants', 'add-tenant', 'update-tenant', 'get-tenant-settings', 'update-tenant-branding', 'check-tenant-budget', 'update-tenant-status', 'delete-tenant',
      'list-connectors', 'save-connector', 'delete-connector', 'sync-connector', 'deploy-workspace', 'google-oauth-start', 'microsoft-oauth-start', 'entra-oauth-start',
      'browse-connector-files', 'sync-selected-files', 'list-slack-channels', 'save-slack-channel', 'list-provider-models', 'bulk-add-users', 'test-rag-chat',
      'n8n-analytics-feed', 'n8n-jira-sync', 'n8n-quota-alert', 'n8n-test-connection', 'list-admin-audit-logs', 'log-admin-action',
      'generate-policy-draft', 'publish-policy-draft'
    ]);
    if (email && !tenantMgmtActions.has(action)) {
      const matchedTenant = await resolveTenantForEmail(email);
      if (!matchedTenant) {
        return res.status(403).json({
          success: false,
          error: `Access restricted: Your email domain is not registered to an active onboarded organization. Contact your Administrator.`,
        });
      }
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
        const n8nRes = await fetch(n8nWebhook, {
          method: 'POST',
          headers: getEmailWebhookHeaders(),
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
        if (!n8nRes.ok) {
          throw new Error(`n8n email-service returned HTTP ${n8nRes.status}`);
        }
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
        `SELECT u.id, u.email, u.full_name, u.department, u.role, u.tenant_id, t.company_name, u.otp_code, u.otp_expires_at
         FROM user_information u
         LEFT JOIN tenants t ON u.tenant_id = t.id
         WHERE u.email = ? LIMIT 1`,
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

      const token = `vps_token_${user.id}_${Date.now()}`;

      return res.json({
        success: true,
        message: 'Verification successful',
        user: {
          id: String(user.id),
          email: user.email,
          full_name: user.full_name,
          department: user.department,
          role: user.role || 'technical',
          tenant_id: user.tenant_id || 1,
          company_name: user.company_name || 'TechyGeekHub',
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
  // 3. ADMIN PORTAL: LIST USERS
  // -------------------------------------------------------------
  if (action === 'list-users') {
    const filterTenantId = query.tenant_id ? Number(query.tenant_id) : null;
    try {
      const sql = filterTenantId
        ? `SELECT u.id, u.email, u.full_name, u.department, u.role, u.tenant_id, t.company_name, u.created_at, u.last_login
           FROM user_information u
           LEFT JOIN tenants t ON u.tenant_id = t.id
           WHERE u.tenant_id = ?
           ORDER BY u.id DESC`
        : `SELECT u.id, u.email, u.full_name, u.department, u.role, u.tenant_id, t.company_name, u.created_at, u.last_login
           FROM user_information u
           LEFT JOIN tenants t ON u.tenant_id = t.id
           ORDER BY u.id DESC`;
      const [rows] = filterTenantId ? await pool.query(sql, [filterTenantId]) : await pool.query(sql);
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
    const rawRole = String(body.role || query.role || 'technical').toLowerCase();
    const role = ['admin', 'hr', 'technical'].includes(rawRole) ? rawRole : 'technical';

    if (!email || !fullName) {
      return res.status(400).json({ success: false, error: 'Email and full name are required.' });
    }

    try {
      const [existing] = await pool.query('SELECT id FROM user_information WHERE email = ? LIMIT 1', [email]);
      if (existing.length > 0) {
        return res.status(409).json({ success: false, error: `User with email ${email} already exists.` });
      }

      const defaultHash = await bcrypt.hash('TechyGeekHub2026!', 10);
      const matchedTenant = await resolveTenantForEmail(email);
      const targetTenantId = body.tenant_id ? Number(body.tenant_id) : (matchedTenant?.id || 1);
      const [result] = await pool.query(
        'INSERT INTO user_information (email, full_name, department, role, tenant_id, password_hash, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, NOW(), NOW())',
        [email, fullName, department, role, targetTenantId, defaultHash]
      );

      const newUser = {
        id: String(result.insertId),
        email,
        full_name: fullName,
        department,
        role,
        tenant_id: targetTenantId,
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
  // 5. ADMIN PORTAL: UPDATE USER ROLE
  // -------------------------------------------------------------
  if (action === 'update-user-role') {
    const rawRole = String(body.role || query.role || 'technical').toLowerCase();
    const role = ['admin', 'hr', 'technical'].includes(rawRole) ? rawRole : 'technical';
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

  // -------------------------------------------------------------
  // 9. MULTI-TENANT: LIST ONBOARDED CUSTOMERS / TENANTS
  // -------------------------------------------------------------
  if (action === 'list-tenants') {
    try {
      const [rows] = await pool.query(`
        SELECT
          t.*,
          (SELECT COUNT(*) FROM user_information u WHERE u.tenant_id = t.id) AS user_count,
          (SELECT COUNT(*) FROM connector_configs cc WHERE cc.tenant_id = t.id AND cc.status = 'connected') AS connector_count,
          (SELECT GROUP_CONCAT(DISTINCT cc.provider) FROM connector_configs cc WHERE cc.tenant_id = t.id AND cc.status = 'connected') AS connected_providers_csv
        FROM tenants t
        ORDER BY t.id DESC
      `);
      const formatted = rows.map((r) => ({
        ...r,
        connected_providers: r.connected_providers_csv ? r.connected_providers_csv.split(',').filter(Boolean) : [],
      }));
      return res.json({ success: true, tenants: formatted });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  }

  // -------------------------------------------------------------
  // 9b. BULK PROVISION USERS (PROD)
  // -------------------------------------------------------------
  if (action === 'bulk-add-users') {
    const rows = Array.isArray(body.users) ? body.users : [];
    const requestedTenantId = Number(body.tenant_id || 1);
    if (rows.length === 0) {
      return res.status(400).json({ success: false, error: 'At least one user row is required.' });
    }
    try {
      let addedCount = 0;
      let skippedCount = 0;
      const errors = [];

      for (const r of rows) {
        const rawEmail = String(r.email || '').trim().toLowerCase();
        const fullName = String(r.full_name || r.name || '').trim() || (rawEmail.split('@')[0] || 'Employee');
        const department = String(r.department || 'General').trim() || 'General';
        const role = ['admin', 'hr', 'technical'].includes(String(r.role || '').trim().toLowerCase())
          ? String(r.role).trim().toLowerCase()
          : 'technical';

        if (!rawEmail || !rawEmail.includes('@')) {
          errors.push(`Invalid email: ${rawEmail || '(empty)'}`);
          continue;
        }
        const [existingRows] = await pool.query('SELECT id FROM user_information WHERE email = ? LIMIT 1', [rawEmail]);
        if (existingRows.length > 0) {
          skippedCount++;
          continue;
        }

        const matchedTenant = await resolveTenantForEmail(rawEmail);
        if (!matchedTenant) {
          errors.push(`${rawEmail}: domain not registered to an active tenant`);
          continue;
        }
        const targetTenantId = requestedTenantId && requestedTenantId === Number(matchedTenant.id) ? requestedTenantId : matchedTenant.id;
        await pool.query(
          'INSERT INTO user_information (full_name, email, department, role, tenant_id, created_at) VALUES (?, ?, ?, ?, ?, NOW())',
          [fullName, rawEmail, department, role, targetTenantId]
        );
        addedCount++;
      }

      return res.json({
        success: true,
        addedCount,
        skippedCount,
        failedCount: errors.length,
        errors,
        message: `Bulk import finished: ${addedCount} added, ${skippedCount} already existed${errors.length ? `, ${errors.length} failed` : ''}.`,
      });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  }

  // -------------------------------------------------------------
  // 10. MULTI-TENANT: ONBOARD NEW CUSTOMER / TENANT
  // -------------------------------------------------------------
  if (action === 'add-tenant') {
    const companyName = (body.company_name || body.companyName || '').trim();
    const allowedDomain = normalizeDomain(body.allowed_domain || body.allowedDomain || '');
    const primaryContactName = (body.primary_contact_name || body.primaryContactName || '').trim();
    const primaryContactEmail = (body.primary_contact_email || body.primaryContactEmail || '').trim().toLowerCase();
    const industry = (body.industry || 'Technology').trim();
    const planTier = (body.plan_tier || body.planTier || 'enterprise').trim().toLowerCase();
    const logoUrl = (body.logo_url || body.logoUrl || '').trim() || null;
    const botDisplayName = (body.bot_display_name || body.botDisplayName || '').trim() || null;
    const welcomeMessage = (body.welcome_message || body.welcomeMessage || '').trim() || null;
    const n8nFolderId = (body.n8n_folder_id || body.n8nFolderId || '').trim() || null;
    const provisionAdmin = body.provision_admin !== false && body.provisionAdmin !== false;

    if (!companyName || !allowedDomain) {
      return res.status(400).json({ success: false, error: 'Company Name and Corporate Email Domain are required.' });
    }
    if (!/^@[a-z0-9.-]+\.[a-z]{2,}$/i.test(allowedDomain)) {
      return res.status(400).json({ success: false, error: 'Please enter a valid corporate domain (e.g. @acme.com).' });
    }
    if (primaryContactEmail && !primaryContactEmail.endsWith(allowedDomain)) {
      return res.status(400).json({
        success: false,
        error: `Primary Admin Email (${primaryContactEmail}) must belong to the customer's domain (${allowedDomain}).`,
      });
    }

    try {
      if (allowedDomain.toLowerCase() !== '@techygeekhub.com') {
        const [dup] = await pool.query('SELECT id FROM tenants WHERE LOWER(allowed_domain) = ? LIMIT 1', [allowedDomain]);
        if (dup.length > 0) {
          return res.status(409).json({ success: false, error: `A customer with domain ${allowedDomain} is already onboarded.` });
        }
      }

      const baseKey = toTenantKey(companyName);
      const [keyDup] = await pool.query('SELECT id FROM tenants WHERE tenant_key = ? LIMIT 1', [baseKey]);
      const tenantKey = keyDup.length > 0 ? `${baseKey}_${Date.now().toString().slice(-4)}` : baseKey;
      const pineconeNamespace = `tenant_${tenantKey}`;

      const [result] = await pool.query(
        `INSERT INTO tenants (tenant_key, company_name, allowed_domain, primary_contact_name, primary_contact_email, industry, plan_tier, logo_url, bot_display_name, welcome_message, pinecone_namespace, n8n_folder_id, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', NOW(), NOW())`,
        [tenantKey, companyName, allowedDomain, primaryContactName || null, primaryContactEmail || null, industry, planTier, logoUrl, botDisplayName, welcomeMessage, pineconeNamespace, n8nFolderId]
      );

      const newTenantId = result.insertId;
      let provisionedAdmin = null;

      if (provisionAdmin && primaryContactEmail && primaryContactName) {
        const [existingUser] = await pool.query('SELECT id FROM user_information WHERE email = ? LIMIT 1', [primaryContactEmail]);
        if (existingUser.length === 0) {
          const defaultHash = await bcrypt.hash('TechyGeekHub2026!', 10);
          await pool.query(
            'INSERT INTO user_information (email, full_name, department, role, tenant_id, password_hash, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, NOW(), NOW())',
            [primaryContactEmail, primaryContactName, 'Administration', 'admin', newTenantId, defaultHash]
          );
          provisionedAdmin = primaryContactEmail;

          const usernamePrefix = primaryContactEmail.split('@')[0];
          await dispatchN8nEmailServiceWebhook('account_activation', {
            event: 'ACCOUNT_ACTIVATION',
            username: primaryContactEmail,
            name: primaryContactName,
            email: primaryContactEmail,
            full_name: primaryContactName,
            user_name: usernamePrefix,
            username_prefix: usernamePrefix,
            department: 'Administration',
            role: 'admin',
            tenant_id: newTenantId,
            company_name: companyName,
            created_at: new Date().toISOString(),
          });
        }
      }

      const [createdRows] = await pool.query('SELECT * FROM tenants WHERE id = ? LIMIT 1', [newTenantId]);
      return res.json({
        success: true,
        message: provisionedAdmin
          ? `Customer ${companyName} onboarded & activation email sent to ${provisionedAdmin}!`
          : `Customer ${companyName} onboarded successfully!`,
        tenant: { ...(createdRows[0] || {}), user_count: provisionedAdmin ? 1 : 0 },
        provisioned_admin: provisionedAdmin,
      });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  }

  // -------------------------------------------------------------
  // 11. MULTI-TENANT: UPDATE TENANT DETAILS
  // -------------------------------------------------------------
  if (action === 'update-tenant') {
    const tenantId = Number(body.id || query.id);
    const companyName = (body.company_name || body.companyName || '').trim();
    const primaryContactName = (body.primary_contact_name || body.primaryContactName || '').trim();
    const primaryContactEmail = (body.primary_contact_email || body.primaryContactEmail || '').trim().toLowerCase();
    const industry = (body.industry || 'Technology').trim();
    const planTier = (body.plan_tier || body.planTier || 'enterprise').trim().toLowerCase();
    const logoUrl = body.logo_url !== undefined ? ((body.logo_url || '').trim() || null) : undefined;
    const botDisplayName = body.bot_display_name !== undefined ? ((body.bot_display_name || '').trim() || null) : undefined;
    const welcomeMessage = body.welcome_message !== undefined ? ((body.welcome_message || '').trim() || null) : undefined;

    if (!tenantId || !companyName) {
      return res.status(400).json({ success: false, error: 'Tenant ID and Company Name are required.' });
    }
    try {
      await pool.query(
        `UPDATE tenants
         SET company_name = ?, primary_contact_name = ?, primary_contact_email = ?, industry = ?, plan_tier = ?,
             logo_url = COALESCE(?, logo_url), bot_display_name = COALESCE(?, bot_display_name), welcome_message = COALESCE(?, welcome_message),
             updated_at = NOW()
         WHERE id = ?`,
        [companyName, primaryContactName || null, primaryContactEmail || null, industry, planTier, logoUrl === undefined ? null : logoUrl, botDisplayName === undefined ? null : botDisplayName, welcomeMessage === undefined ? null : welcomeMessage, tenantId]
      );
      return res.json({ success: true, message: `Customer "${companyName}" updated successfully.` });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  }

  if (action === 'get-tenant-settings') {
    const tenantId = Number(query.tenant_id || body.tenant_id || body.id || 1);
    try {
      const [rows] = await pool.query('SELECT * FROM tenants WHERE id = ? LIMIT 1', [tenantId]);
      if (rows.length === 0) {
        return res.status(404).json({ success: false, error: 'Tenant not found.' });
      }
      return res.json({ success: true, tenant: rows[0] });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  }

  if (action === 'update-tenant-branding') {
    const tenantId = Number(body.id || body.tenant_id || 1);
    const companyName = (body.company_name || '').trim();
    if (!tenantId || !companyName) {
      return res.status(400).json({ success: false, error: 'Tenant ID and Company Name are required.' });
    }
    try {
      await pool.query(
        `UPDATE tenants
         SET company_name = ?,
             industry = COALESCE(?, industry),
             primary_contact_name = ?,
             primary_contact_email = ?,
             logo_url = ?,
             bot_display_name = ?,
             welcome_message = ?,
             monthly_token_budget = COALESCE(?, monthly_token_budget),
             monthly_dollar_budget = COALESCE(?, monthly_dollar_budget),
             primary_model = COALESCE(?, primary_model),
             use_primary_as_fallback = COALESCE(?, use_primary_as_fallback),
             fallback_model = COALESCE(?, fallback_model),
             stakeholder_emails = COALESCE(?, stakeholder_emails),
             updated_at = NOW()
         WHERE id = ?`,
        [
          companyName,
          body.industry ? String(body.industry).trim() : null,
          body.primary_contact_name ? String(body.primary_contact_name).trim() : null,
          body.primary_contact_email ? String(body.primary_contact_email).trim().toLowerCase() : null,
          body.logo_url ? String(body.logo_url).trim() : null,
          body.bot_display_name ? String(body.bot_display_name).trim() : null,
          body.welcome_message ? String(body.welcome_message).trim() : null,
          body.monthly_token_budget !== undefined ? Number(body.monthly_token_budget) : null,
          body.monthly_dollar_budget !== undefined ? Number(body.monthly_dollar_budget) : null,
          body.primary_model ? String(body.primary_model).trim() : null,
          body.use_primary_as_fallback !== undefined ? (body.use_primary_as_fallback ? 1 : 0) : null,
          body.fallback_model ? String(body.fallback_model).trim() : null,
          body.stakeholder_emails !== undefined ? String(body.stakeholder_emails || '').trim() : null,
          tenantId,
        ]
      );
      const [rows] = await pool.query('SELECT * FROM tenants WHERE id = ? LIMIT 1', [tenantId]);
      return res.json({ success: true, message: 'Workspace branding saved.', tenant: rows[0] || null });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  }

  if (action === 'check-tenant-budget') {
    const tenantId = Number(body.tenant_id || body.id || 1);
    const monthlyTokens = Number(body.monthly_tokens || 0);
    const monthlyCost = Number(body.monthly_cost || 0);
    const monthKey = new Date().toISOString().slice(0, 7);
    try {
      const [rows] = await pool.query('SELECT * FROM tenants WHERE id = ? LIMIT 1', [tenantId]);
      const tenant = rows[0];
      if (!tenant) return res.status(404).json({ success: false, error: 'Tenant not found.' });

      const tokenBudget = Number(tenant.monthly_token_budget || 5000000);
      const dollarBudget = Number(tenant.monthly_dollar_budget || 50);
      const fallbackModel = tenant.fallback_model || 'models/gemini-2.5-flash';
      const tokenPct = tokenBudget > 0 ? (monthlyTokens / tokenBudget) * 100 : 0;
      const dollarPct = dollarBudget > 0 ? (monthlyCost / dollarBudget) * 100 : 0;
      const maxPct = Math.max(tokenPct, dollarPct);

      let triggered80 = false;
      let triggered100 = false;
      let fallbackResult = null;
      const slug = String(tenant.tenant_key || tenant.company_name || 'tenant').toLowerCase().replace(/[^a-z0-9]+/g, '-');
      const alertWebhook = tenantId === 1
        ? 'https://n8n.srv1901759.hstgr.cloud/webhook/quota-alert'
        : `https://n8n.srv1901759.hstgr.cloud/webhook/${slug}-quota-alert`;

      if (maxPct >= 80 && tenant.budget_alert_80_sent_month !== monthKey) {
        triggered80 = true;
        const msg80 = `⚠️ AI Budget 80% Warning (${tenant.company_name}): ${Math.round(maxPct)}% used (${monthlyTokens.toLocaleString()} / ${tokenBudget.toLocaleString()} tokens, $${monthlyCost.toFixed(2)} / $${dollarBudget.toFixed(2)}).`;
        await pool.query('UPDATE tenants SET budget_alert_80_sent_month = ? WHERE id = ?', [monthKey, tenantId]);
        await fetch(alertWebhook, {
          method: 'POST',
          headers: getEmailWebhookHeaders(),
          body: JSON.stringify({ event: 'TENANT_AI_BUDGET_80', tenant: tenant.company_name, summary: msg80 }),
        }).catch(() => {});
        const recipients = String(tenant.stakeholder_emails || tenant.primary_contact_email || '').trim();
        if (recipients) {
          await dispatchN8nEmailServiceWebhook('budget_alert', {
            email: recipients,
            company_name: tenant.company_name,
            subject: `AI Budget 80% Warning — ${tenant.company_name}`,
            summary: msg80,
          });
        }
      }

      if (maxPct >= 100 && tenant.budget_alert_100_sent_month !== monthKey) {
        triggered100 = true;
        fallbackResult = await applyTenantModelFallback(tenant, fallbackModel).catch((e) => ({ applied: false, error: e.message }));
        const msg100 = `🚨 AI Budget 100% Reached (${tenant.company_name}): ${Math.round(maxPct)}% used. Automatic fallback to ${fallbackModel} ${fallbackResult?.applied ? 'activated' : 'triggered'}.`;
        await pool.query(
          'UPDATE tenants SET budget_alert_100_sent_month = ?, fallback_active = 1 WHERE id = ?',
          [monthKey, tenantId]
        );
        await fetch(alertWebhook, {
          method: 'POST',
          headers: getEmailWebhookHeaders(),
          body: JSON.stringify({ event: 'TENANT_AI_BUDGET_100_FALLBACK', tenant: tenant.company_name, summary: msg100 }),
        }).catch(() => {});
        const recipients = String(tenant.stakeholder_emails || tenant.primary_contact_email || '').trim();
        if (recipients) {
          await dispatchN8nEmailServiceWebhook('budget_alert', {
            email: recipients,
            company_name: tenant.company_name,
            subject: `AI Budget 100% Reached & Fallback Activated — ${tenant.company_name}`,
            summary: msg100,
          });
        }
      }

      return res.json({
        success: true,
        month: monthKey,
        maxPct: Math.round(maxPct),
        triggered80,
        triggered100,
        fallbackActive: Boolean(tenant.fallback_active || triggered100),
        fallbackModel,
        fallbackResult,
      });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  }

  if (action === 'n8n-analytics-feed') {
    const tenantName = query.tenant_name || body.tenant_name || '';
    const params = new URLSearchParams();
    if (tenantName) params.set('tenant_name', String(tenantName).trim());
    params.set('_t', String(Date.now()));
    try {
      const upstream = await fetch(`https://n8n.srv1901759.hstgr.cloud/webhook/hr-agent-analytics-live?${params.toString()}`, {
        method: 'GET',
        headers: { ...getEmailWebhookHeaders(), Accept: 'application/json' },
      });
      const text = await upstream.text();
      return res.status(upstream.status).send(text || '[]');
    } catch (err) {
      return res.status(502).json({ success: false, error: err.message });
    }
  }

  if (action === 'n8n-jira-sync') {
    try {
      const upstream = await fetch('https://n8n.srv1901759.hstgr.cloud/webhook/sync-jira-ticket-status', {
        method: 'POST',
        headers: getEmailWebhookHeaders(),
        body: JSON.stringify(body || {}),
      });
      const text = await upstream.text();
      return res.status(upstream.status).send(text || JSON.stringify({ success: upstream.ok }));
    } catch (err) {
      return res.status(502).json({ success: false, error: err.message });
    }
  }

  if (action === 'n8n-quota-alert') {
    const targetUrl = String(body.webhook_url || '').trim() || 'https://n8n.srv1901759.hstgr.cloud/webhook/quota-alert';
    try {
      const upstream = await fetch(targetUrl, {
        method: 'POST',
        headers: getEmailWebhookHeaders(),
        body: JSON.stringify(body.payload || body),
      });
      const text = await upstream.text();
      return res.status(upstream.status).json({ success: upstream.ok, status: upstream.status, body: text });
    } catch (err) {
      return res.status(502).json({ success: false, error: err.message });
    }
  }

  if (action === 'n8n-test-connection') {
    const base = String(body.baseUrl || process.env.N8N_BASE_URL || 'https://n8n.srv1901759.hstgr.cloud').replace(/\/+$/, '');
    const key = String(body.apiKey || process.env.N8N_API_KEY || '').trim();
    const start = Date.now();
    try {
      const upstream = await fetch(`${base}/api/v1/workflows?limit=1`, {
        headers: { 'X-N8N-API-KEY': key, Accept: 'application/json' },
      });
      const data = await upstream.json().catch(() => ({}));
      if (!upstream.ok) return res.status(upstream.status).json({ success: false, error: data?.message || `HTTP ${upstream.status}` });
      return res.json({ success: true, latencyMs: Date.now() - start, message: `Connected (${Date.now() - start}ms)`, data });
    } catch (err) {
      return res.status(502).json({ success: false, error: err.message });
    }
  }

  if (action === 'list-admin-audit-logs') {
    const tid = Number(query.tenant_id || body.tenant_id || 0);
    try {
      const [rows] = tid
        ? await pool.query('SELECT * FROM admin_audit_logs WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 200', [tid])
        : await pool.query('SELECT * FROM admin_audit_logs ORDER BY created_at DESC LIMIT 200');
      return res.json({ success: true, logs: rows });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  }

  if (action === 'log-admin-action') {
    try {
      await pool.query(
        `INSERT INTO admin_audit_logs (tenant_id, actor_email, actor_name, action_type, target_resource, before_value, after_value, ip_address)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          Number(body.tenant_id || 1),
          String(body.actor_email || 'admin'),
          String(body.actor_name || 'Admin'),
          String(body.action_type || 'config_updated'),
          String(body.target_resource || ''),
          body.before_value !== undefined && body.before_value !== null ? String(typeof body.before_value === 'object' ? JSON.stringify(body.before_value) : body.before_value) : null,
          body.after_value !== undefined && body.after_value !== null ? String(typeof body.after_value === 'object' ? JSON.stringify(body.after_value) : body.after_value) : null,
          String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || ''),
        ]
      );
      return res.json({ success: true });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  }

  // -------------------------------------------------------------
  // 12. MULTI-TENANT: UPDATE TENANT STATUS (active / suspended)
  // -------------------------------------------------------------
  if (action === 'update-tenant-status') {
    const tenantId = Number(body.id || query.id);
    const status = (body.status || query.status) === 'suspended' ? 'suspended' : 'active';
    if (!tenantId) {
      return res.status(400).json({ success: false, error: 'Tenant ID is required.' });
    }
    if (tenantId === 1 && status === 'suspended') {
      return res.status(400).json({ success: false, error: 'Primary platform tenant cannot be suspended.' });
    }
    try {
      await pool.query('UPDATE tenants SET status = ?, updated_at = NOW() WHERE id = ?', [status, tenantId]);
      return res.json({ success: true, message: `Tenant status updated to ${status}.` });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  }

  // -------------------------------------------------------------
  // 12. MULTI-TENANT: DELETE TENANT
  // -------------------------------------------------------------
  if (action === 'delete-tenant') {
    const tenantId = Number(body.id || query.id);
    if (!tenantId) {
      return res.status(400).json({ success: false, error: 'Tenant ID is required.' });
    }
    if (tenantId === 1) {
      return res.status(400).json({ success: false, error: 'Primary platform tenant cannot be deleted.' });
    }
    try {
      await pool.query('DELETE FROM connector_configs WHERE tenant_id = ?', [tenantId]);
      await pool.query('DELETE FROM user_information WHERE tenant_id = ?', [tenantId]);
      await pool.query('DELETE FROM tenants WHERE id = ?', [tenantId]);
      return res.json({ success: true, message: 'Customer tenant and its associated users removed.' });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  }

  // -------------------------------------------------------------
  // 13. STAGE 2: LIST TENANT CONNECTORS (Sources, Channels, Vector DB, LLM)
  // -------------------------------------------------------------
  if (action === 'list-connectors') {
    const tenantId = Number(query.tenant_id || body.tenant_id || 1);
    const category = (query.category || body.category || '').trim();
    try {
      const sql = category
        ? 'SELECT * FROM connector_configs WHERE tenant_id = ? AND category = ? ORDER BY id DESC'
        : 'SELECT * FROM connector_configs WHERE tenant_id = ? ORDER BY id DESC';
      const [rows] = category ? await pool.query(sql, [tenantId, category]) : await pool.query(sql, [tenantId]);
      const normalized = (rows || []).map((r) => {
        let selectedFiles = [];
        if (r.selected_files_json) {
          try {
            selectedFiles = JSON.parse(r.selected_files_json);
          } catch {}
        }
        return { ...r, selected_files: Array.isArray(selectedFiles) ? selectedFiles : [] };
      });
      return res.json({ success: true, connectors: normalized, n8n_api_ready: isN8nApiConfigured() });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  }

  // -------------------------------------------------------------
  // 14. STAGE 2: SAVE & PROVISION CONNECTOR IN N8N (Tenant-Named)
  // -------------------------------------------------------------
  if (action === 'save-connector') {
    const existingId = body.id ? Number(body.id) : null;
    const tenantId = Number(body.tenant_id || 1);
    const category = (body.category || '').trim(); // 'source_drive' | 'channel' | 'vector_db' | 'llm' | 'embedding'
    const provider = (body.provider || '').trim().toLowerCase();
    const authMode = (body.auth_mode || 'api_key').trim().toLowerCase();
    const targetResource = (body.target_resource || '').trim();
    const configSummary = (body.config_summary || '').trim();
    const credentialData = {
      ...(body.credential_data || {}),
      ...(targetResource ? { target_resource: targetResource } : {}),
    };

    if (!category || !provider) {
      return res.status(400).json({ success: false, error: 'Category and provider are required.' });
    }

    try {
      await verifyConnectorCredentials(provider, authMode, credentialData);

      const [tenantRows] = await pool.query('SELECT * FROM tenants WHERE id = ? LIMIT 1', [tenantId]);
      const tenant = tenantRows[0] || { id: tenantId, company_name: 'TechyGeekHub', tenant_key: 'techygeekhub', pinecone_namespace: 'tenant_techygeekhub' };

      let existingRow = null;
      if (existingId) {
        const [exRows] = await pool.query('SELECT * FROM connector_configs WHERE id = ? AND tenant_id = ? LIMIT 1', [existingId, tenantId]);
        existingRow = exRows[0] || null;
      }

      // 1. Folder & Workflows are created together when clicking "Deploy AI Workspace"
      const folderId = tenant.n8n_folder_id || existingRow?.n8n_folder_id || null;

      // 2. Create or Update tenant-named credential in n8n Credential Manager (<CompanyName>_<PROVIDER>)
      let credResult = {
        credentialName: buildTenantResourceName(tenant.company_name, provider.toUpperCase()),
        credentialType: resolveN8nCredentialType(provider, authMode),
        n8nCredentialId: existingRow?.n8n_credential_id || null,
        mode: 'local_saved',
      };
      try {
        credResult = existingRow?.n8n_credential_id
          ? await updateTenantCredential(existingRow.n8n_credential_id, tenant, { provider, authMode, credentialData })
          : await createTenantCredential(tenant, { provider, authMode, credentialData });
      } catch (credErr) {
        console.warn('[n8n Credential Warning]', credErr.message);
        if (isN8nApiConfigured()) {
          return res.status(400).json({ success: false, error: `n8n Credential Error: ${credErr.message}` });
        }
      }

      const clonedWfId = existingRow?.n8n_workflow_id || null;

      const status = credResult.n8nCredentialId ? 'connected' : 'configured_pending_sync';
      let savedRecordId = existingRow?.id || null;
      if (existingRow) {
        await pool.query(
          `UPDATE connector_configs
           SET auth_mode = ?, target_resource = ?, config_summary = ?, n8n_credential_id = ?, n8n_folder_id = ?, n8n_workflow_id = ?, status = ?, updated_at = NOW()
           WHERE id = ? AND tenant_id = ?`,
          [authMode, targetResource || null, configSummary || null, credResult.n8nCredentialId, folderId, clonedWfId, status, existingRow.id, tenantId]
        );
      } else {
        const [insertRes] = await pool.query(
          `INSERT INTO connector_configs
           (tenant_id, category, provider, credential_name, auth_mode, target_resource, config_summary, n8n_credential_id, n8n_folder_id, n8n_workflow_id, status, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())`,
          [
            tenantId,
            category,
            provider,
            credResult.credentialName,
            authMode,
            targetResource || null,
            configSummary || null,
            credResult.n8nCredentialId,
            folderId,
            clonedWfId,
            status,
          ]
        );
        savedRecordId = insertRes.insertId;
      }

      const [savedRows] = await pool.query('SELECT * FROM connector_configs WHERE id = ? LIMIT 1', [savedRecordId]);
      return res.json({
        success: true,
        connector: savedRows[0],
        n8n_api_ready: isN8nApiConfigured(),
        message: credResult.n8nCredentialId
          ? `${existingRow ? 'Updated' : 'Connected'} ${credResult.credentialName} in n8n.`
          : `Saved ${credResult.credentialName} locally (add N8N_API_KEY in .env to push live to n8n).`,
      });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  }

  // -------------------------------------------------------------
  // 15. STAGE 2: DELETE CONNECTOR
  // -------------------------------------------------------------
  if (action === 'delete-connector') {
    const connId = Number(body.id || query.id);
    const tenantId = Number(body.tenant_id || query.tenant_id || 1);
    if (!connId) {
      return res.status(400).json({ success: false, error: 'Connector ID is required.' });
    }
    try {
      const [rows] = await pool.query('SELECT * FROM connector_configs WHERE id = ? AND tenant_id = ? LIMIT 1', [connId, tenantId]);
      if (rows[0]?.n8n_credential_id) {
        await deleteTenantCredential(rows[0].n8n_credential_id);
      }
      await pool.query('DELETE FROM connector_configs WHERE id = ? AND tenant_id = ?', [connId, tenantId]);
      return res.json({ success: true, message: 'Connector disconnected and removed.' });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  }

  // -------------------------------------------------------------
  // 16. STAGE 2: SYNC / TEST CONNECTOR
  // -------------------------------------------------------------
  if (action === 'sync-connector') {
    const connId = Number(body.id || query.id);
    const tenantId = Number(body.tenant_id || query.tenant_id || 1);
    if (!connId) {
      return res.status(400).json({ success: false, error: 'Connector ID is required.' });
    }
    try {
      await pool.query('UPDATE connector_configs SET last_synced_at = NOW(), updated_at = NOW() WHERE id = ? AND tenant_id = ?', [connId, tenantId]);
      return res.json({ success: true, message: 'Connector sync timestamp updated.' });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  }

  if (action === 'browse-connector-files') {
    const connId = Number(body.id || query.id);
    const tenantId = Number(body.tenant_id || query.tenant_id || 1);
    const folderId = String(body.folder_id || query.folder_id || '').trim();
    if (!connId) {
      return res.status(400).json({ success: false, error: 'Connector ID is required.' });
    }
    try {
      const [rows] = await pool.query('SELECT * FROM connector_configs WHERE id = ? AND tenant_id = ? LIMIT 1', [connId, tenantId]);
      const conn = rows[0];
      if (!conn) {
        return res.status(404).json({ success: false, error: 'Connector not found.' });
      }
      const listing = await browseConnectorFiles(conn, folderId);
      return res.json({ success: true, ...listing });
    } catch (err) {
      return res.status(400).json({ success: false, error: err.message });
    }
  }

  if (action === 'sync-selected-files') {
    const connId = Number(body.id || query.id);
    const tenantId = Number(body.tenant_id || query.tenant_id || 1);
    const files = Array.isArray(body.files) ? body.files : [];
    if (!connId) {
      return res.status(400).json({ success: false, error: 'Connector ID is required.' });
    }
    try {
      const [tenantRows] = await pool.query('SELECT * FROM tenants WHERE id = ? LIMIT 1', [tenantId]);
      const tenant = tenantRows[0] || { id: tenantId, company_name: 'TechyGeekHub' };
      const [connRows] = await pool.query('SELECT * FROM connector_configs WHERE id = ? AND tenant_id = ? LIMIT 1', [connId, tenantId]);
      const conn = connRows[0];
      if (!conn) {
        return res.status(404).json({ success: false, error: 'Connector not found.' });
      }
      const cleanSelected = files.map((f) => ({
        id: f.id,
        name: f.name,
        mimeType: f.mimeType || '',
        parentFolderId: f.parentFolderId || 'root',
      }));
      const fileListText = cleanSelected.map((f) => f.name).slice(0, 3).join(', ') + (cleanSelected.length > 3 ? ` +${cleanSelected.length - 3} more` : '');
      const summary = `${conn.provider} (${conn.auth_mode}) • Selected: ${fileListText}`;
      await pool.query(
        'UPDATE connector_configs SET config_summary = ?, selected_files_json = ?, last_synced_at = NOW(), updated_at = NOW() WHERE id = ? AND tenant_id = ?',
        [summary, JSON.stringify(cleanSelected), connId, tenantId]
      ).catch(async () => {
        await pool.query('ALTER TABLE connector_configs ADD COLUMN selected_files_json LONGTEXT NULL').catch(() => {});
        await pool.query(
          'UPDATE connector_configs SET config_summary = ?, selected_files_json = ?, last_synced_at = NOW(), updated_at = NOW() WHERE id = ? AND tenant_id = ?',
          [summary, JSON.stringify(cleanSelected), connId, tenantId]
        );
      });

      let result = { mode: 'db_saved', syncedCount: cleanSelected.length, message: `Saved ${cleanSelected.length} selected file(s).` };
      try {
        result = await syncSelectedFilesToPinecone(tenant, conn, files);
      } catch (n8nErr) {
        result.warning = n8nErr.message;
      }
      return res.json({ success: true, selected_files: cleanSelected, ...result });
    } catch (err) {
      return res.status(400).json({ success: false, error: err.message });
    }
  }

  // -------------------------------------------------------------
  // 17. STAGE 3: DEPLOY & ACTIVATE ALL 4 TENANT WORKFLOWS IN N8N
  // -------------------------------------------------------------
  if (action === 'deploy-workspace') {
    const tenantId = Number(body.tenant_id || query.tenant_id || 1);
    try {
      const [tenantRows] = await pool.query('SELECT * FROM tenants WHERE id = ? LIMIT 1', [tenantId]);
      const tenant = tenantRows[0];
      if (!tenant) {
        return res.status(404).json({ success: false, error: 'Customer tenant not found.' });
      }
      const [allConnectors] = await pool.query('SELECT * FROM connector_configs WHERE tenant_id = ? ORDER BY id DESC', [tenantId]);
      const selectedIds = Array.isArray(body.selected_connector_ids)
        ? new Set(body.selected_connector_ids.map((id) => Number(id)))
        : null;
      const connectors = selectedIds && selectedIds.size > 0
        ? allConnectors.filter((c) => selectedIds.has(Number(c.id)) || c.category === 'hrms')
        : allConnectors;
      const deployment = await deployTenantWorkflows(tenant, connectors);

      if (deployment.folderId && deployment.folderId !== tenant.n8n_folder_id) {
        await pool.query('UPDATE tenants SET n8n_folder_id = ? WHERE id = ?', [deployment.folderId, tenantId]);
      }

      return res.json({
        success: true,
        ...deployment,
        message: `Deployed ${deployment.workflows.length} workflows into ${deployment.folderName}!`,
      });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  }

  // -------------------------------------------------------------
  // 18. GOOGLE DRIVE OAUTH2 POPUP START
  // -------------------------------------------------------------
  if (action === 'entra-oauth-start') {
    const clientId = (process.env.AZURE_AD_CLIENT_ID || process.env.AZURE_CLIENT_ID || '').trim();
    const clientSecret = (process.env.AZURE_AD_CLIENT_SECRET || process.env.AZURE_CLIENT_SECRET || '').trim();
    const azureTenantId = (process.env.AZURE_AD_TENANT_ID || process.env.AZURE_TENANT_ID || 'common').trim() || 'common';
    if (!clientId || !clientSecret) {
      return res.status(400).json({
        success: false,
        error: 'Microsoft Entra ID SSO is not configured yet. Add AZURE_AD_CLIENT_ID and AZURE_AD_CLIENT_SECRET in .env, or sign in using 6-digit Email OTP.',
      });
    }
    const origin = (process.env.BACKEND_PUBLIC_URL || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '');
    const redirectUri = `${origin}/api/oauth/entra/callback`;
    const state = `entra_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    pendingMicrosoftOAuth.set(state, {
      provider: 'entra_login',
      azureTenantId,
      clientId,
      clientSecret,
      redirectUri,
      scopes: 'openid profile email User.Read',
      createdAt: Date.now(),
    });
    const authUrl = buildMicrosoftOAuthUrl({
      clientId,
      tenantId: azureTenantId,
      redirectUri,
      state,
      scopes: 'openid profile email User.Read',
      provider: 'teams',
    });
    return res.json({ success: true, authUrl, redirectUri });
  }

  if (action === 'microsoft-oauth-start') {
    const tenantId = Number(body.tenant_id || 1);
    const existingId = body.id ? Number(body.id) : null;
    const msProvider = (body.provider || 'sharepoint').trim() === 'teams' ? 'teams' : 'sharepoint';
    const folderId = (body.folder_id || 'root').trim();
    const targetResource = (body.target_resource || '').trim();
    const subdomain = (body.subdomain || '').trim();
    const azureTenantId = (body.azure_tenant_id || 'common').trim() || 'common';
    const clientId = (body.client_id || '').trim();
    const clientSecret = (body.client_secret || '').trim();
    const defaultScopes = msProvider === 'teams'
      ? 'openid offline_access User.Read Chat.ReadWrite'
      : 'Sites.Read.All Files.Read.All offline_access';
    const scopes = (body.scopes || defaultScopes).trim();
    const origin = (process.env.BACKEND_PUBLIC_URL || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '');
    const redirectUri = `${origin}/api/oauth/microsoft/callback`;

    if ((msProvider === 'sharepoint' && !subdomain) || !clientId || !clientSecret) {
      return res.status(400).json({
        success: false,
        error: msProvider === 'teams'
          ? 'Azure Tenant ID, Teams App Client ID, and Client Secret are required.'
          : 'SharePoint Subdomain, Client ID, and Client Secret are required.',
      });
    }

    const state = `ms_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    pendingMicrosoftOAuth.set(state, {
      tenantId,
      existingId,
      provider: msProvider,
      folderId,
      targetResource,
      subdomain,
      azureTenantId,
      clientId,
      clientSecret,
      scopes,
      redirectUri,
      createdAt: Date.now(),
    });
    const authUrl = buildMicrosoftOAuthUrl({ clientId, tenantId: azureTenantId, redirectUri, state, scopes, subdomain, provider: msProvider });
    return res.json({ success: true, authUrl, redirectUri });
  }

  if (action === 'list-slack-channels') {
    const connId = Number(body.id || query.id || 0);
    const tenantId = Number(body.tenant_id || query.tenant_id || 1);
    const token = String(body.token || body.secret || '').trim();
    try {
      if (connId) {
        const [rows] = await pool.query('SELECT * FROM connector_configs WHERE id = ? AND tenant_id = ? LIMIT 1', [connId, tenantId]);
        const conn = rows[0];
        if (!conn) return res.status(404).json({ success: false, error: 'Slack connector not found.' });
        const channels = await browseSlackChannels(conn);
        return res.json({ success: true, channels });
      }
      if (!token) {
        return res.status(400).json({ success: false, error: 'Slack connector ID or Bot Token is required.' });
      }
      const slRes = await fetch(
        'https://slack.com/api/conversations.list?types=public_channel,private_channel&exclude_archived=true&limit=200',
        { headers: { Authorization: `Bearer ${token}` } }
      );
      const slData = await slRes.json().catch(() => ({}));
      if (!slData.ok) {
        return res.status(400).json({ success: false, error: `Slack API error: ${slData.error || 'invalid_auth'}` });
      }
      const channels = (slData.channels || []).map((ch) => ({
        id: ch.id,
        name: ch.name,
        is_private: Boolean(ch.is_private),
      }));
      return res.json({ success: true, channels });
    } catch (err) {
      return res.status(400).json({ success: false, error: err.message });
    }
  }

  if (action === 'test-rag-chat') {
    const tenantId = Number(body.tenant_id || query.tenant_id || 1);
    const question = String(body.question || '').trim();
    const userName = String(body.user_name || '').trim();
    const userEmail = String(body.user_email || '').trim();
    try {
      const [tenantRows] = await pool.query('SELECT * FROM tenants WHERE id = ? LIMIT 1', [tenantId]);
      const tenant = tenantRows[0] || { id: tenantId, company_name: 'TechyGeekHub' };
      const result = await runTenantSandboxQuery(tenant, question, userName, userEmail);
      return res.json({ success: true, ...result });
    } catch (err) {
      return res.status(400).json({ success: false, error: err.message });
    }
  }

  if (action === 'generate-policy-draft') {
    const tenantId = Number(body.tenant_id || query.tenant_id || 1);
    const question = String(body.question || '').trim();
    const topic = String(body.topic || 'General HR Policies').trim();
    const occurrences = Number(body.occurrences || 1);
    const sampleAnswer = String(body.sample_answer || '').trim();
    try {
      const [tenantRows] = await pool.query('SELECT * FROM tenants WHERE id = ? LIMIT 1', [tenantId]);
      const tenant = tenantRows[0] || { id: tenantId, company_name: 'TechyGeekHub' };
      const [connectors] = await pool.query('SELECT * FROM connector_configs WHERE tenant_id = ? AND category = ?', [tenantId, 'llm']);
      const draft = await generatePolicyGapDraft(tenant, { question, topic, occurrences, sampleAnswer, connectors });
      return res.json({ success: true, ...draft });
    } catch (err) {
      return res.status(400).json({ success: false, error: err.message });
    }
  }

  if (action === 'publish-policy-draft') {
    const tenantId = Number(body.tenant_id || query.tenant_id || 1);
    const connectorId = Number(body.connector_id || 0);
    const folderId = String(body.folder_id || '').trim();
    const fileName = String(body.file_name || '').trim();
    const content = String(body.content || '').trim();
    const question = String(body.question || '').trim();
    const actorEmail = String(body.actor_email || 'hr-admin').trim();
    const actorName = String(body.actor_name || 'HR Admin').trim();
    if (!connectorId) {
      return res.status(400).json({ success: false, error: 'Please select a SharePoint or Google Drive connector.' });
    }
    try {
      const [tenantRows] = await pool.query('SELECT * FROM tenants WHERE id = ? LIMIT 1', [tenantId]);
      const tenant = tenantRows[0] || { id: tenantId, company_name: 'TechyGeekHub' };
      const [connRows] = await pool.query('SELECT * FROM connector_configs WHERE id = ? AND tenant_id = ? LIMIT 1', [connectorId, tenantId]);
      const connector = connRows[0];
      if (!connector) {
        return res.status(404).json({ success: false, error: 'Selected knowledge source connector not found.' });
      }
      const published = await publishPolicyDraftToConnector(tenant, connector, { fileName, content, folderId });
      await pool.query(
        `INSERT INTO admin_audit_logs (tenant_id, actor_email, actor_name, action_type, target_resource, before_value, after_value, ip_address)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          tenantId,
          actorEmail,
          actorName,
          'publish_policy_draft',
          published?.file?.name || fileName,
          question ? `Gap: ${question.slice(0, 120)}` : 'Policy Gap',
          `${connector.provider} (${published.mode})`,
          String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || ''),
        ]
      ).catch(() => {});
      return res.json({ success: true, ...published });
    } catch (err) {
      return res.status(400).json({ success: false, error: err.message });
    }
  }

  if (action === 'save-slack-channel') {
    const connId = Number(body.id || query.id);
    const tenantId = Number(body.tenant_id || query.tenant_id || 1);
    const channel = String(body.channel || '').trim();
    if (!connId || !channel) {
      return res.status(400).json({ success: false, error: 'Connector ID and Slack channel are required.' });
    }
    try {
      await pool.query(
        'UPDATE connector_configs SET target_resource = ?, config_summary = ?, updated_at = NOW() WHERE id = ? AND tenant_id = ?',
        [channel, `Slack (bot_token) • Channel: ${channel}`, connId, tenantId]
      );
      return res.json({ success: true, channel, message: `Bound Slack channel ${channel} successfully.` });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  }

  if (action === 'list-provider-models') {
    const provider = String(body.provider || '').trim();
    const secret = String(body.secret || body.apiKey || '').trim();
    if (!provider || !secret) {
      return res.status(400).json({ success: false, error: 'Provider and API key are required to load live models.' });
    }
    try {
      let models = [];
      if (provider === 'gemini' || provider === 'gemini_embed') {
        const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(secret)}`);
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d?.error?.message || `Gemini API error (${r.status})`);
        models = (d.models || [])
          .filter((m) => {
            const methods = m.supportedGenerationMethods || [];
            return provider === 'gemini_embed' ? methods.includes('embedContent') : methods.includes('generateContent');
          })
          .map((m) => ({ value: m.name, label: `${m.displayName || m.name} (${m.name})` }));
      } else if (provider === 'openai' || provider === 'openai_embed') {
        const r = await fetch('https://api.openai.com/v1/models', { headers: { Authorization: `Bearer ${secret}` } });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d?.error?.message || `OpenAI API error (${r.status})`);
        models = (d.data || [])
          .filter((m) => (provider === 'openai_embed' ? m.id.includes('embedding') : m.id.startsWith('gpt-') || m.id.startsWith('o')))
          .sort((a, b) => a.id.localeCompare(b.id))
          .map((m) => ({ value: m.id, label: m.id }));
      } else if (provider === 'claude') {
        const r = await fetch('https://api.anthropic.com/v1/models', {
          headers: { 'x-api-key': secret, 'anthropic-version': '2023-06-01' },
        });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d?.error?.message || `Anthropic API error (${r.status})`);
        models = (d.data || []).map((m) => ({ value: m.id, label: `${m.display_name || m.id} (${m.id})` }));
      } else if (provider === 'mistral' || provider === 'mistral_embed') {
        const r = await fetch('https://api.mistral.ai/v1/models', { headers: { Authorization: `Bearer ${secret}` } });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d?.message || `Mistral API error (${r.status})`);
        models = (d.data || [])
          .filter((m) => (provider === 'mistral_embed' ? m.id.includes('embed') : !m.id.includes('embed')))
          .map((m) => ({ value: m.id, label: m.id }));
      } else if (provider === 'openrouter') {
        const r = await fetch('https://openrouter.ai/api/v1/models', { headers: { Authorization: `Bearer ${secret}` } });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d?.error?.message || `OpenRouter API error (${r.status})`);
        models = (d.data || []).slice(0, 120).map((m) => ({ value: m.id, label: `${m.name || m.id} (${m.id})` }));
      } else if (provider === 'cohere_embed') {
        const r = await fetch('https://api.cohere.com/v1/models', { headers: { Authorization: `Bearer ${secret}` } });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d?.message || `Cohere API error (${r.status})`);
        models = (d.models || []).map((m) => ({ value: m.name, label: m.name }));
      }
      return res.json({ success: true, models });
    } catch (err) {
      return res.status(400).json({ success: false, error: err.message });
    }
  }

  if (action === 'google-oauth-start') {
    const tenantId = Number(body.tenant_id || 1);
    const existingId = body.id ? Number(body.id) : null;
    const folderId = (body.folder_id || '').trim();
    const clientId = (body.client_id || process.env.GOOGLE_OAUTH_CLIENT_ID || '').trim();
    const clientSecret = (body.client_secret || process.env.GOOGLE_OAUTH_CLIENT_SECRET || '').trim();
    const origin = (process.env.BACKEND_PUBLIC_URL || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '');
    const redirectUri = `${origin}/api/oauth/google/callback`;

    if (!clientId || !clientSecret) {
      return res.status(400).json({ success: false, error: 'Google OAuth2 Client ID and Client Secret are required.' });
    }

    const state = `g_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    pendingGoogleOAuth.set(state, { tenantId, existingId, folderId, clientId, clientSecret, redirectUri, createdAt: Date.now() });
    const authUrl = buildGoogleOAuthUrl({ clientId, redirectUri, state });
    return res.json({ success: true, authUrl, redirectUri });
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
      const [rows] = await pool.query('SELECT id, email, full_name, department, password_hash, must_reset_password FROM user_information WHERE email = ? LIMIT 1', [email]);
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

      const token = `vps_token_${user.id}_${Date.now()}`;

      return res.json({
        success: true,
        message: 'Login successful',
        user: {
          id: String(user.id),
          email: user.email,
          full_name: user.full_name,
          department: user.department,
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
    const feedRes = await fetch(`https://n8n.srv1901759.hstgr.cloud/webhook/hr-agent-analytics-live?_t=${Date.now()}`, {
      method: 'GET',
      headers: { ...getEmailWebhookHeaders(), Accept: 'application/json' },
    });
    if (!feedRes.ok) {
      console.error(`[Quota] Analytics feed returned HTTP ${feedRes.status}`);
      return null;
    }
    const data = await feedRes.json();
    return Array.isArray(data) ? data : [];
  } catch (err) {
    console.error('[Quota] Failed to fetch analytics feed:', err.message);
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

    const targetUrl = String(settings.teams_webhook_url || '').trim() || 'https://n8n.srv1901759.hstgr.cloud/webhook/quota-alert';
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
      headers: getEmailWebhookHeaders(),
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

async function runServerQuotaAlertSweep() {
  if (!pool) return;
  try {
    const [rows] = await pool.query('SELECT * FROM quota_settings WHERE id = 1 LIMIT 1');
    const settings = rows[0];
    if (!settings) return;

    const logs = await fetchAnalyticsLogs();
    if (!logs || logs.length === 0) return;

    const resets = JSON.parse(settings.resets_json || '{}');
    const msgLimit = Number(settings.daily_message_limit) || 5;
    const tknLimit = Number(settings.daily_token_limit) || 25000;
    const globalResetTime = settings.global_reset_at ? new Date(settings.global_reset_at).getTime() : 0;
    const { todayDateStr, todayStartTime } = getIstTodayBounds();

    const byEmployee = new Map();
    for (const log of logs) {
      const logTime = log.createdAt ? new Date(log.createdAt).getTime() : 0;
      if (!logTime || logTime < todayStartTime) continue;
      if (globalResetTime && logTime <= globalResetTime) continue;

      const rawName = String(log.NAME || log.name || log.EmployeeName || '').trim();
      const rawEmail = String(log.EMAIL || log.email || '').trim();
      const key = (rawEmail || rawName).toLowerCase();
      if (!key) continue;

      let empResetTime = 0;
      for (const [rKey, resetObj] of Object.entries(resets || {})) {
        const k = rKey.toLowerCase();
        const rName = String(resetObj?.employeeName || '').trim().toLowerCase();
        const rEmail = String(resetObj?.email || '').trim().toLowerCase();
        if ((rawEmail && ((rEmail && rEmail === rawEmail.toLowerCase()) || k === rawEmail.toLowerCase())) ||
            (rawName && (k === rawName.toLowerCase() || (rName && rName === rawName.toLowerCase())))) {
          const t = resetObj.timestamp || (resetObj.resetAt ? new Date(resetObj.resetAt).getTime() : 0);
          if (t > empResetTime) empResetTime = t;
        }
      }
      if (empResetTime && logTime <= empResetTime) continue;

      const entry = byEmployee.get(key) || {
        name: rawName || rawEmail,
        email: rawEmail,
        todayQueries: 0,
        todayTokens: 0,
      };
      if (!entry.name && rawName) entry.name = rawName;
      if (!entry.email && rawEmail) entry.email = rawEmail;

      entry.todayQueries += 1;
      const pt = Number(log.PROMPT_TOKENS || log.promptTokens || 0);
      const ct = Number(log.COMPLETION_TOKENS || log.completionTokens || 0);
      const tt = Number(log.TOTAL_TOKENS || log.totalTokens || (pt + ct));
      entry.todayTokens += tt;
      byEmployee.set(key, entry);
    }

    for (const emp of byEmployee.values()) {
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

    // Load settings from quota_settings table
    const [rows] = await pool.query('SELECT * FROM quota_settings WHERE id = 1 LIMIT 1');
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
      const empEmail = (req.body?.employeeEmail || req.query.email || '').trim();
      if (empName) {
        resets[empName.toLowerCase()] = {
          employeeName: empName,
          email: empEmail,
          resetAt: new Date().toISOString(),
          timestamp: Date.now(),
        };
        await pool.query('UPDATE quota_settings SET resets_json = ? WHERE id = 1', [JSON.stringify(resets)]);
      }
      return res.json({ success: true, message: `Quota for ${empName} reset to 0 in database` });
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

      // Fetch live audit logs from n8n webhook (with Basic Auth headers)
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

      // Find user-specific reset timestamp strictly for this user
      let empResetTime = 0;
      for (const [key, resetObj] of Object.entries(resets || {})) {
        const k = key.toLowerCase();
        const rName = String(resetObj?.employeeName || '').trim().toLowerCase();
        const rEmail = String(resetObj?.email || '').trim().toLowerCase();
        const isMatch =
          (targetEmail && ((rEmail && rEmail === targetEmail) || k === targetEmail)) ||
          (targetName && (k === targetName || (rName && rName === targetName)));
        if (isMatch) {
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
// MICROSOFT ENTRA ID LOGIN CALLBACK
// -----------------------------------------------------------------------------
app.get('/api/oauth/entra/callback', async (req, res) => {
  const { code, state, error, error_description } = req.query;
  res.setHeader('Content-Type', 'text/html');

  if (error) {
    return res.send(renderOAuthPopupResultHtml({
      success: false,
      message: `Microsoft Entra sign-in denied: ${error_description || error}`,
      eventType: 'TGH_ENTRA_LOGIN_DONE',
      title: 'Microsoft Entra ID Sign-In',
    }));
  }

  const pending = pendingMicrosoftOAuth.get(String(state || ''));
  if (!pending || pending.provider !== 'entra_login') {
    return res.send(renderOAuthPopupResultHtml({
      success: false,
      message: 'Entra sign-in session expired. Please try again.',
      eventType: 'TGH_ENTRA_LOGIN_DONE',
      title: 'Microsoft Entra ID Sign-In',
    }));
  }
  pendingMicrosoftOAuth.delete(String(state));

  try {
    const tokenRes = await fetch(`https://login.microsoftonline.com/${encodeURIComponent(pending.azureTenantId)}/oauth2/v2.0/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: pending.clientId,
        client_secret: pending.clientSecret,
        code: String(code || ''),
        redirect_uri: pending.redirectUri,
        grant_type: 'authorization_code',
        scope: pending.scopes,
      }),
    });
    const tokenData = await tokenRes.json().catch(() => ({}));
    if (!tokenRes.ok || !tokenData.access_token) {
      throw new Error(tokenData.error_description || tokenData.error || 'Failed to verify Microsoft Entra token.');
    }
    const meRes = await fetch('https://graph.microsoft.com/v1.0/me', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    const me = await meRes.json().catch(() => ({}));
    const msEmail = String(me.mail || me.userPrincipalName || '').trim().toLowerCase();
    if (!msEmail) throw new Error('Could not read your corporate email from Microsoft Entra ID.');

    const [uRows] = await pool.query(
      `SELECT u.id, u.email, u.full_name, u.department, u.role, u.tenant_id, t.company_name, t.status AS tenant_status
       FROM user_information u
       LEFT JOIN tenants t ON t.id = u.tenant_id
       WHERE u.email = ? LIMIT 1`,
      [msEmail]
    );
    const user = uRows[0];
    if (!user) {
      throw new Error(`Account ${msEmail} is not provisioned yet. Please ask your Administrator to add your account.`);
    }
    if (user.tenant_status && user.tenant_status !== 'active') {
      throw new Error('Your organization account is currently suspended.');
    }
    await pool.query('UPDATE user_information SET last_login = NOW() WHERE id = ?', [user.id]);

    const sessionUser = {
      id: user.id,
      email: user.email,
      full_name: user.full_name,
      department: user.department,
      role: user.role || 'technical',
      tenant_id: user.tenant_id || 1,
      company_name: user.company_name || 'Organization',
      last_login: new Date().toISOString(),
    };
    const token = Buffer.from(JSON.stringify({ id: user.id, email: user.email, role: user.role, ts: Date.now() })).toString('base64');

    return res.send(`<!DOCTYPE html><html><head><title>Microsoft Entra ID Sign-In</title></head><body style="font-family:system-ui,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;background:#0f172a;color:#e2e8f0;"><div style="text-align:center"><h2 style="color:#34d399">✓ Signed in with Microsoft Entra ID</h2><p>Completing sign-in for ${sessionUser.email}...</p></div><script>if(window.opener){window.opener.postMessage(${JSON.stringify({ type: 'TGH_ENTRA_LOGIN_DONE', success: true, user: sessionUser, token })}, '*');}setTimeout(function(){window.close();},600);</script></body></html>`);
  } catch (err) {
    return res.send(renderOAuthPopupResultHtml({
      success: false,
      message: err.message || 'Microsoft Entra ID sign-in failed.',
      eventType: 'TGH_ENTRA_LOGIN_DONE',
      title: 'Microsoft Entra ID Sign-In',
    }));
  }
});

// -----------------------------------------------------------------------------
// MICROSOFT SHAREPOINT OAUTH2 CALLBACK
// -----------------------------------------------------------------------------
app.get('/api/oauth/microsoft/callback', async (req, res) => {
  const { code, state, error, error_description } = req.query;
  res.setHeader('Content-Type', 'text/html');

  if (error) {
    return res.send(renderOAuthPopupResultHtml({
      success: false,
      message: `Microsoft OAuth denied: ${error_description || error}`,
      eventType: 'TGH_MICROSOFT_OAUTH_DONE',
      title: 'Microsoft SharePoint Authorization',
    }));
  }

  const pending = pendingMicrosoftOAuth.get(String(state || ''));
  if (!pending) {
    return res.send(renderOAuthPopupResultHtml({
      success: false,
      message: 'OAuth session expired or invalid. Please try again.',
      eventType: 'TGH_MICROSOFT_OAUTH_DONE',
      title: 'Microsoft SharePoint Authorization',
    }));
  }
  pendingMicrosoftOAuth.delete(String(state));

  try {
    const msProvider = pending.provider === 'teams' ? 'teams' : 'sharepoint';
    const msTitle = msProvider === 'teams' ? 'Microsoft Teams Authorization' : 'Microsoft SharePoint Authorization';
    const { tokenData, cleanFolderId, cleanSubdomain, siteName } = await exchangeAndVerifyMicrosoftOAuth({
      code: String(code || ''),
      clientId: pending.clientId,
      clientSecret: pending.clientSecret,
      tenantId: pending.azureTenantId,
      redirectUri: pending.redirectUri,
      subdomain: pending.subdomain,
      folderId: pending.folderId,
      scopes: pending.scopes,
      provider: msProvider,
    });

    const [tenantRows] = await pool.query('SELECT * FROM tenants WHERE id = ? LIMIT 1', [pending.tenantId]);
    const tenant = tenantRows[0] || { id: pending.tenantId, company_name: 'TechyGeekHub', pinecone_namespace: 'tenant_techygeekhub' };
    const folderId = tenant.n8n_folder_id || null;

    const credPayload = {
      subdomain: cleanSubdomain,
      azureTenantId: pending.azureTenantId,
      clientId: pending.clientId,
      clientSecret: pending.clientSecret,
      scopes: pending.scopes,
      oauthTokenData: {
        access_token: tokenData.access_token,
        refresh_token: tokenData.refresh_token || '',
        token_type: tokenData.token_type || 'Bearer',
        scope: tokenData.scope || pending.scopes || (msProvider === 'teams' ? 'openid offline_access User.Read Chat.ReadWrite' : 'Sites.Read.All Files.Read.All offline_access'),
      },
    };

    const credResult = await createTenantCredential(tenant, {
      provider: msProvider,
      authMode: 'oauth2',
      credentialData: credPayload,
    });

    const connCategory = msProvider === 'teams' ? 'channel' : 'source_drive';
    const connTarget = msProvider === 'teams' ? (pending.targetResource || '') : (cleanFolderId || 'root');
    const connSummary = msProvider === 'teams'
      ? `Microsoft Teams OAuth2 (${siteName}${pending.targetResource ? ` • ${pending.targetResource}` : ' • All Chats'})`
      : `Microsoft SharePoint OAuth2 (${cleanSubdomain}.sharepoint.com • ${siteName})`;

    await pool.query(
      `INSERT INTO connector_configs
        (tenant_id, category, provider, credential_name, auth_mode, target_resource, config_summary, n8n_credential_id, n8n_folder_id, status, last_synced_at)
       VALUES (?, ?, ?, ?, 'oauth2', ?, ?, ?, ?, 'connected', NOW())
       ON DUPLICATE KEY UPDATE
        auth_mode = 'oauth2',
        target_resource = VALUES(target_resource),
        config_summary = VALUES(config_summary),
        n8n_credential_id = COALESCE(VALUES(n8n_credential_id), n8n_credential_id),
        n8n_folder_id = COALESCE(VALUES(n8n_folder_id), n8n_folder_id),
        status = 'connected',
        last_synced_at = NOW()`,
      [
        pending.tenantId,
        connCategory,
        msProvider,
        credResult.credentialName,
        connTarget,
        connSummary,
        credResult.n8nCredentialId,
        folderId,
      ]
    );

    return res.send(renderOAuthPopupResultHtml({
      success: true,
      message: `Microsoft SharePoint authorized & verified for ${siteName}!`,
      eventType: 'TGH_MICROSOFT_OAUTH_DONE',
      title: 'Microsoft SharePoint Authorization',
      successTitle: '✓ SharePoint Connected',
    }));
  } catch (err) {
    return res.send(renderOAuthPopupResultHtml({
      success: false,
      message: err.message || 'Microsoft SharePoint OAuth failed.',
      eventType: 'TGH_MICROSOFT_OAUTH_DONE',
      title: 'Microsoft SharePoint Authorization',
    }));
  }
});

// -----------------------------------------------------------------------------
// GOOGLE DRIVE OAUTH2 CALLBACK
// -----------------------------------------------------------------------------
app.get('/api/oauth/google/callback', async (req, res) => {
  const { code, state, error } = req.query;
  res.setHeader('Content-Type', 'text/html');

  if (error) {
    return res.send(renderOAuthPopupResultHtml({ success: false, message: `Google OAuth denied: ${error}` }));
  }

  const pending = pendingGoogleOAuth.get(String(state || ''));
  if (!pending) {
    return res.send(renderOAuthPopupResultHtml({ success: false, message: 'OAuth session expired or invalid. Please try again.' }));
  }
  pendingGoogleOAuth.delete(String(state));

  try {
    const { tokenData, cleanFolderId, folderName } = await exchangeAndVerifyGoogleOAuth({
      code: String(code || ''),
      clientId: pending.clientId,
      clientSecret: pending.clientSecret,
      redirectUri: pending.redirectUri,
      folderId: pending.folderId,
    });

    const [tenantRows] = await pool.query('SELECT * FROM tenants WHERE id = ? LIMIT 1', [pending.tenantId]);
    const tenant = tenantRows[0] || { id: pending.tenantId, company_name: 'TechyGeekHub', pinecone_namespace: 'tenant_techygeekhub' };
    const folderId = tenant.n8n_folder_id || null;

    const credPayload = {
      clientId: pending.clientId,
      clientSecret: pending.clientSecret,
      oauthTokenData: {
        access_token: tokenData.access_token,
        refresh_token: tokenData.refresh_token || '',
        token_type: tokenData.token_type || 'Bearer',
        scope: tokenData.scope || 'https://www.googleapis.com/auth/drive.readonly',
      },
    };

    const credResult = await createTenantCredential(tenant, {
      provider: 'google_drive',
      authMode: 'oauth2',
      credentialData: credPayload,
    });

    await pool.query(
      `INSERT INTO connector_configs
       (tenant_id, category, provider, credential_name, auth_mode, target_resource, config_summary, n8n_credential_id, n8n_folder_id, status, created_at, updated_at)
       VALUES (?, 'source_drive', 'google_drive', ?, 'oauth2', ?, ?, ?, ?, ?, NOW(), NOW())`,
      [
        pending.tenantId,
        credResult.credentialName,
        cleanFolderId || null,
        `Google Drive OAuth2 (${folderName || 'Verified'})`,
        credResult.n8nCredentialId,
        folderId,
        credResult.n8nCredentialId ? 'connected' : 'configured_pending_sync',
      ]
    );

    return res.send(renderOAuthPopupResultHtml({
      success: true,
      message: `Verified folder "${folderName || 'Google Drive'}" and created ${credResult.credentialName}!`,
    }));
  } catch (err) {
    return res.send(renderOAuthPopupResultHtml({ success: false, message: err.message }));
  }
});

// -----------------------------------------------------------------------------
// N8N CORS PROXY (Allowlisted to configured n8n host & webhook/workflow paths)
// -----------------------------------------------------------------------------
function isAllowedProxyTarget(rawUrl) {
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
  if (parsed.hostname.toLowerCase() !== allowedHost) {
    return { allowed: false, reason: 'Target host is not in allowlist' };
  }
  const pathname = parsed.pathname.replace(/\/+$/, '');
  if (pathname.startsWith('/webhook/') || pathname.startsWith('/webhook-test/') || pathname === '/api/v1/workflows') {
    return { allowed: true };
  }
  return { allowed: false, reason: 'Target path is not in allowlist' };
}

app.use('/api/proxy', async (req, res) => {
  try {
    const targetUrl = req.query.url;
    if (!targetUrl) {
      return res.status(400).json({ error: 'Missing target url parameter' });
    }

    const check = isAllowedProxyTarget(targetUrl);
    if (!check.allowed) {
      console.warn(`[Proxy Blocked] reason="${check.reason}" url="${targetUrl}"`);
      return res.status(403).json({ error: `Forbidden: ${check.reason}` });
    }

    const headers = { ...req.headers };
    delete headers.host;
    delete headers.origin;
    delete headers.referer;
    delete headers.cookie;
    delete headers['x-auth-token'];

    const upstreamRes = await fetch(targetUrl, {
      method: req.method,
      headers: {
        ...headers,
        'User-Agent': 'TGH-HR-Agent-VPS-Proxy/1.0',
      },
    });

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
  // Run server-side quota alert sweep every 2 minutes so Teams alerts fire 24/7 even when no browser UI is open
  setTimeout(() => runServerQuotaAlertSweep().catch(() => {}), 30 * 1000);
  setInterval(() => runServerQuotaAlertSweep().catch(() => {}), 2 * 60 * 1000);
});
