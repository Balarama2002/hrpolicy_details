import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import nodemailer from 'nodemailer';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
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
} from './server/services/n8nConnectorProvisioner.js';

dotenv.config({ override: true });

// Custom dev middleware: proxies n8n requests and provides local dev mock for Hostinger API
function devApiPlugin() {
  const DEV_STORE_PATH = path.resolve(process.cwd(), 'node_modules/.cache/tgh-dev-store.json');

  const devUsers = new Map([
    ['admin@techygeekhub.com', {
      id: '1',
      email: 'admin@techygeekhub.com',
      full_name: 'HR Administrator',
      department: 'Human Resources (HR)',
      role: 'admin',
      tenant_id: 1,
      company_name: 'TechyGeekHub',
      created_at: new Date().toISOString(),
      last_login: new Date().toISOString(),
    }],
    ['cbala@techygeekhub.com', {
      id: '2',
      email: 'cbala@techygeekhub.com',
      full_name: 'Cherukuri Bala Rama Krishna',
      department: 'Engineering & IT',
      role: 'admin', // Admin access enabled so user can manage users and switch views
      tenant_id: 1,
      company_name: 'TechyGeekHub',
      created_at: new Date().toISOString(),
      last_login: new Date().toISOString(),
    }],
    ['demo@techygeekhub.com', {
      id: '3',
      email: 'demo@techygeekhub.com',
      full_name: 'TechyGeekHub Demo',
      department: 'Engineering & IT',
      role: 'technical',
      tenant_id: 1,
      company_name: 'TechyGeekHub',
      created_at: new Date().toISOString(),
      last_login: new Date().toISOString(),
    }],
  ]);

  const devTenants = new Map([
    [1, {
      id: 1,
      tenant_key: 'techygeekhub',
      company_name: 'TechyGeekHub',
      allowed_domain: '@techygeekhub.com',
      primary_contact_name: 'Cherukuri Bala Rama Krishna',
      primary_contact_email: 'cbala@techygeekhub.com',
      industry: 'Software & AI Consulting',
      plan_tier: 'enterprise',
      pinecone_namespace: 'tenant_techygeekhub',
      n8n_folder_id: null,
      status: 'active',
      created_at: new Date().toISOString(),
    }],
  ]);
  let nextDevTenantId = 2;

  const devConnectors = new Map();
  let nextDevConnectorId = 1;
  const devOtps = new Map();
  const pendingGoogleOAuth = new Map();
  const pendingMicrosoftOAuth = new Map();
  const devUserWebhookCooldown = new Map();
  const devAdminAuditLogs = [];
  const devRateLimits = new Map();

  function checkDevRateLimit(ip, bucket = 'api', maxPerMin = 150) {
    const key = `${ip || 'local'}:${bucket}`;
    const now = Date.now();
    const entry = devRateLimits.get(key) || { count: 0, resetAt: now + 60000 };
    if (now > entry.resetAt) {
      entry.count = 0;
      entry.resetAt = now + 60000;
    }
    entry.count += 1;
    devRateLimits.set(key, entry);
    return entry.count <= maxPerMin;
  }

  function recordDevAdminAudit({
    tenant_id = 1,
    actor_email = 'system',
    actor_name = 'Admin',
    action_type,
    target_resource = '',
    before_value = null,
    after_value = null,
    ip_address = 'localhost',
  }) {
    devAdminAuditLogs.unshift({
      id: `audit_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      tenant_id: Number(tenant_id || 1),
      actor_email,
      actor_name,
      action_type,
      target_resource,
      before_value: before_value !== null && typeof before_value === 'object' ? JSON.stringify(before_value) : (before_value ?? ''),
      after_value: after_value !== null && typeof after_value === 'object' ? JSON.stringify(after_value) : (after_value ?? ''),
      ip_address,
      created_at: new Date().toISOString(),
    });
    if (devAdminAuditLogs.length > 500) devAdminAuditLogs.length = 500;
    saveDevStore();
  }

  // Persist local dev tenants, users, and connectors across Vite restarts
  function loadDevStore() {
    try {
      if (fs.existsSync(DEV_STORE_PATH)) {
        const raw = JSON.parse(fs.readFileSync(DEV_STORE_PATH, 'utf-8'));
        if (Array.isArray(raw.users)) {
          raw.users.forEach((u) => devUsers.set(u.email, u));
        }
        if (Array.isArray(raw.tenants)) {
          raw.tenants.forEach((t) => devTenants.set(Number(t.id), t));
          nextDevTenantId = Math.max(nextDevTenantId, ...raw.tenants.map((t) => Number(t.id) + 1));
        }
        if (Array.isArray(raw.connectors)) {
          raw.connectors.forEach((c) => devConnectors.set(Number(c.id), c));
          nextDevConnectorId = Math.max(nextDevConnectorId, ...raw.connectors.map((c) => Number(c.id) + 1));
        }
        if (Array.isArray(raw.adminAuditLogs)) {
          devAdminAuditLogs.push(...raw.adminAuditLogs.slice(0, 500));
        }
      }
    } catch (e) {}
  }

  function saveDevStore() {
    try {
      fs.mkdirSync(path.dirname(DEV_STORE_PATH), { recursive: true });
      fs.writeFileSync(DEV_STORE_PATH, JSON.stringify({
        users: Array.from(devUsers.values()),
        tenants: Array.from(devTenants.values()),
        connectors: Array.from(devConnectors.values()),
        adminAuditLogs: devAdminAuditLogs.slice(0, 500),
      }, null, 2));
    } catch (e) {}
  }

  loadDevStore();
  const N8N_EMAIL_SERVICE_URL = process.env.N8N_EMAIL_SERVICE_WEBHOOK_URL || 'https://n8n.srv1901759.hstgr.cloud/webhook/email-service';

  function getDevEmailWebhookHeaders() {
    const headers = { 'Content-Type': 'application/json' };
    const u = process.env.N8N_WEBHOOK_BASIC_USER || process.env.N8N_EMAIL_BASIC_USER || '';
    const p = process.env.N8N_WEBHOOK_BASIC_PASS || process.env.N8N_EMAIL_BASIC_PASS || '';
    if (u && p) {
      headers.Authorization = `Basic ${Buffer.from(`${u}:${p}`).toString('base64')}`;
    }
    return headers;
  }

  async function dispatchDevN8nWebhook(actionName, payload = {}) {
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
        headers: getDevEmailWebhookHeaders(),
        body: JSON.stringify(body),
      });
      console.log(`[DEV n8n Webhook] email-service (${actionName}) dispatched: HTTP ${response.status}`);
      return { ok: response.ok, status: response.status };
    } catch (err) {
      console.warn(`[DEV n8n Webhook] email-service (${actionName}) dispatch warning:`, err.message);
      return { ok: false, status: 0, error: err.message };
    }
  }
  const devQuotaConfig = {
    dailyMessageLimit: 5,
    dailyTokenLimit: 25000,
    alertIntervalHours: 6,
    teamsWebhookUrl: 'https://n8n.srv1901759.hstgr.cloud/webhook/quota-alert',
    resets: {},
    globalResetAt: null,
  };

  return {
    name: 'dev-api-plugin',
    configureServer(server) {
      // 1. Hostinger API mock for local Vite dev server (when running without local PHP)
      server.middlewares.use(async (req, res, next) => {
        const urlObj = new URL(req.url, 'http://localhost:5173');

        // Microsoft Entra ID Login Callback (Local Dev)
        if (urlObj.pathname === '/api/oauth/entra/callback') {
          res.setHeader('Content-Type', 'text/html');
          const code = urlObj.searchParams.get('code') || '';
          const state = urlObj.searchParams.get('state') || '';
          const oauthErr = urlObj.searchParams.get('error_description') || urlObj.searchParams.get('error');

          if (oauthErr) {
            res.end(renderOAuthPopupResultHtml({
              success: false,
              message: `Microsoft Entra sign-in denied: ${oauthErr}`,
              eventType: 'TGH_ENTRA_LOGIN_DONE',
              title: 'Microsoft Entra ID Sign-In',
            }));
            return;
          }

          const pending = pendingMicrosoftOAuth.get(state);
          if (!pending || pending.provider !== 'entra_login') {
            res.end(renderOAuthPopupResultHtml({
              success: false,
              message: 'Entra sign-in session expired. Please try again.',
              eventType: 'TGH_ENTRA_LOGIN_DONE',
              title: 'Microsoft Entra ID Sign-In',
            }));
            return;
          }
          pendingMicrosoftOAuth.delete(state);

          try {
            const tokenRes = await fetch(`https://login.microsoftonline.com/${encodeURIComponent(pending.azureTenantId)}/oauth2/v2.0/token`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
              body: new URLSearchParams({
                client_id: pending.clientId,
                client_secret: pending.clientSecret,
                code,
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

            const user = devUsers.get(msEmail);
            if (!user) {
              throw new Error(`Account ${msEmail} is not provisioned yet. Please ask your Administrator to add your account.`);
            }
            const tenantRecord = devTenants.get(Number(user.tenant_id || 1));
            if (tenantRecord && tenantRecord.status !== 'active') {
              throw new Error('Your organization account is currently suspended.');
            }
            user.last_login = new Date().toISOString();
            saveDevStore();

            const sessionUser = {
              id: user.id,
              email: user.email,
              full_name: user.full_name,
              department: user.department,
              role: user.role || 'technical',
              tenant_id: user.tenant_id || 1,
              company_name: tenantRecord?.company_name || user.company_name || 'Organization',
              logo_url: tenantRecord?.logo_url || null,
              bot_display_name: tenantRecord?.bot_display_name || null,
              welcome_message: tenantRecord?.welcome_message || null,
              last_login: user.last_login,
            };
            const token = Buffer.from(JSON.stringify({ id: user.id, email: user.email, role: user.role, ts: Date.now() })).toString('base64');

            res.end(`<!DOCTYPE html><html><head><title>Microsoft Entra ID Sign-In</title></head><body style="font-family:system-ui,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;background:#0f172a;color:#e2e8f0;"><div style="text-align:center"><h2 style="color:#34d399">✓ Signed in with Microsoft Entra ID</h2><p>Completing sign-in for ${sessionUser.email}...</p></div><script>if(window.opener){window.opener.postMessage(${JSON.stringify({ type: 'TGH_ENTRA_LOGIN_DONE', success: true, user: sessionUser, token })}, '*');}setTimeout(function(){window.close();},600);</script></body></html>`);
          } catch (err) {
            res.end(renderOAuthPopupResultHtml({
              success: false,
              message: err.message || 'Microsoft Entra ID sign-in failed.',
              eventType: 'TGH_ENTRA_LOGIN_DONE',
              title: 'Microsoft Entra ID Sign-In',
            }));
          }
          return;
        }

        // Google Drive OAuth2 Callback (Local Dev)
        if (urlObj.pathname === '/api/oauth/microsoft/callback') {
          res.setHeader('Content-Type', 'text/html');
          const code = urlObj.searchParams.get('code') || '';
          const state = urlObj.searchParams.get('state') || '';
          const oauthErr = urlObj.searchParams.get('error_description') || urlObj.searchParams.get('error');

          if (oauthErr) {
            res.end(renderOAuthPopupResultHtml({
              success: false,
              message: `Microsoft OAuth denied: ${oauthErr}`,
              eventType: 'TGH_MICROSOFT_OAUTH_DONE',
              title: 'Microsoft SharePoint Authorization',
            }));
            return;
          }

          const pending = pendingMicrosoftOAuth.get(state);
          if (!pending) {
            res.end(renderOAuthPopupResultHtml({
              success: false,
              message: 'OAuth session expired or invalid. Please try again.',
              eventType: 'TGH_MICROSOFT_OAUTH_DONE',
              title: 'Microsoft SharePoint Authorization',
            }));
            return;
          }
          pendingMicrosoftOAuth.delete(state);

          try {
            const msProvider = pending.provider === 'teams' ? 'teams' : 'sharepoint';
            const msTitle = msProvider === 'teams' ? 'Microsoft Teams Authorization' : 'Microsoft SharePoint Authorization';
            const { tokenData, cleanFolderId, cleanSubdomain, siteName } = await exchangeAndVerifyMicrosoftOAuth({
              code,
              clientId: pending.clientId,
              clientSecret: pending.clientSecret,
              tenantId: pending.azureTenantId,
              redirectUri: pending.redirectUri,
              subdomain: pending.subdomain,
              folderId: pending.folderId,
              scopes: pending.scopes,
              provider: msProvider,
            });

            const tenant = devTenants.get(pending.tenantId) || { id: pending.tenantId, company_name: 'TechyGeekHub', pinecone_namespace: 'tenant_techygeekhub' };
            const folderId = tenant.n8n_folder_id || null;

            const credResult = await createTenantCredential(tenant, {
              provider: msProvider,
              authMode: 'oauth2',
              credentialData: {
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
              },
            });

            const connId = pending.existingId || nextDevConnectorId++;
            const record = {
              id: connId,
              tenant_id: pending.tenantId,
              category: msProvider === 'teams' ? 'channel' : 'source_drive',
              provider: msProvider,
              credential_name: credResult.credentialName,
              auth_mode: 'oauth2',
              subdomain: cleanSubdomain,
              target_resource: msProvider === 'teams' ? (pending.targetResource || '') : (cleanFolderId || 'root'),
              config_summary: msProvider === 'teams'
                ? `Microsoft Teams OAuth2 (${siteName}${pending.targetResource ? ` • ${pending.targetResource}` : ' • All Chats'})`
                : `Microsoft SharePoint OAuth2 (${cleanSubdomain}.sharepoint.com • ${siteName})`,
              n8n_credential_id: credResult.n8nCredentialId,
              n8n_folder_id: folderId,
              status: 'connected',
              last_synced_at: new Date().toISOString(),
              created_at: new Date().toISOString(),
            };
            devConnectors.set(connId, record);
            saveDevStore();

            res.end(renderOAuthPopupResultHtml({
              success: true,
              message: msProvider === 'teams'
                ? `Microsoft Teams authorized & verified for ${siteName}!`
                : `Microsoft SharePoint authorized & verified for ${siteName}!`,
              connector: record,
              eventType: 'TGH_MICROSOFT_OAUTH_DONE',
              title: msTitle,
              successTitle: msProvider === 'teams' ? '✓ Microsoft Teams Connected' : '✓ SharePoint Connected',
            }));
          } catch (err) {
            const msTitle = pending?.provider === 'teams' ? 'Microsoft Teams Authorization' : 'Microsoft SharePoint Authorization';
            res.end(renderOAuthPopupResultHtml({
              success: false,
              message: err.message || 'Microsoft OAuth failed.',
              eventType: 'TGH_MICROSOFT_OAUTH_DONE',
              title: msTitle,
            }));
          }
          return;
        }

        if (urlObj.pathname === '/api/oauth/google/callback') {
          res.setHeader('Content-Type', 'text/html');
          const code = urlObj.searchParams.get('code') || '';
          const state = urlObj.searchParams.get('state') || '';
          const oauthErr = urlObj.searchParams.get('error');

          if (oauthErr) {
            res.end(renderOAuthPopupResultHtml({ success: false, message: `Google OAuth denied: ${oauthErr}` }));
            return;
          }

          const pending = pendingGoogleOAuth.get(state);
          if (!pending) {
            res.end(renderOAuthPopupResultHtml({ success: false, message: 'OAuth session expired or invalid. Please try again.' }));
            return;
          }
          pendingGoogleOAuth.delete(state);

          try {
            const { tokenData, cleanFolderId, folderName } = await exchangeAndVerifyGoogleOAuth({
              code,
              clientId: pending.clientId,
              clientSecret: pending.clientSecret,
              redirectUri: pending.redirectUri,
              folderId: pending.folderId,
            });

            const tenant = devTenants.get(pending.tenantId) || { id: pending.tenantId, company_name: 'TechyGeekHub', pinecone_namespace: 'tenant_techygeekhub' };
            const folderId = tenant.n8n_folder_id || null;

            const credResult = await createTenantCredential(tenant, {
              provider: 'google_drive',
              authMode: 'oauth2',
              credentialData: {
                clientId: pending.clientId,
                clientSecret: pending.clientSecret,
                oauthTokenData: {
                  access_token: tokenData.access_token,
                  refresh_token: tokenData.refresh_token || '',
                  token_type: tokenData.token_type || 'Bearer',
                  scope: tokenData.scope || 'https://www.googleapis.com/auth/drive.readonly',
                },
              },
            });

            const connId = pending.existingId || nextDevConnectorId++;
            const record = {
              id: connId,
              tenant_id: pending.tenantId,
              category: 'source_drive',
              provider: 'google_drive',
              credential_name: credResult.credentialName,
              auth_mode: 'oauth2',
              target_resource: cleanFolderId || null,
              config_summary: `Google Drive OAuth2 (${folderName || 'Verified'})`,
              n8n_credential_id: credResult.n8nCredentialId,
              n8n_folder_id: folderId,
              status: credResult.n8nCredentialId ? 'connected' : 'configured_pending_sync',
              last_synced_at: new Date().toISOString(),
              created_at: new Date().toISOString(),
            };
            devConnectors.set(connId, record);
            saveDevStore();

            res.end(renderOAuthPopupResultHtml({
              success: true,
              message: `Verified folder "${folderName || 'Google Drive'}" and created ${credResult.credentialName}!`,
              connector: record,
            }));
          } catch (err) {
            res.end(renderOAuthPopupResultHtml({ success: false, message: err.message }));
          }
          return;
        }

        // Test DB diagnostic endpoint
        if (urlObj.pathname === '/api/test.php' || urlObj.pathname === '/api/health' || urlObj.pathname === '/api/test') {
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({
            status: 'ok',
            connected: true,
            database_host: 'localhost (Hostinger MySQL)',
            database_name: 'u123456789_hragent',
            table_exists: true,
            user_count: devUsers.size,
            allowed_domain: '@techygeekhub.com',
            mode: 'Vite Local Dev Simulation / Production PHP files ready in public/api/',
          }));
          return;
        }

        // Hostinger Auth endpoint
        if (urlObj.pathname === '/api/auth.php' || urlObj.pathname === '/api/auth') {
          const action = urlObj.searchParams.get('action');

          let bodyText = '';
          req.on('data', (chunk) => { bodyText += chunk; });
          req.on('end', async () => {
            try {
              const body = bodyText ? JSON.parse(bodyText) : {};
              const reqAction = action || body.action;
              const email = (body.email || '').trim().toLowerCase();
              const password = body.password || '';

              res.setHeader('Content-Type', 'application/json');

              // Mandatory company domain check against active onboarded tenants
              const tenantMgmtActions = new Set([
                'list-tenants', 'add-tenant', 'update-tenant', 'get-tenant-settings', 'update-tenant-branding', 'check-tenant-budget', 'update-tenant-status', 'delete-tenant',
                'list-connectors', 'save-connector', 'delete-connector', 'sync-connector', 'deploy-workspace', 'google-oauth-start', 'microsoft-oauth-start', 'entra-oauth-start',
                'browse-connector-files', 'sync-selected-files', 'list-slack-channels', 'save-slack-channel', 'list-provider-models', 'bulk-add-users', 'test-rag-chat',
                'n8n-analytics-feed', 'n8n-jira-sync', 'n8n-quota-alert', 'n8n-test-connection', 'list-admin-audit-logs', 'log-admin-action',
                'generate-policy-draft', 'publish-policy-draft'
              ]);
              const clientIp = req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'localhost';
              const isAuthAttempt = reqAction === 'send-otp' || reqAction === 'verify-otp' || reqAction === 'login';
              if (!checkDevRateLimit(clientIp, isAuthAttempt ? 'auth' : 'api', isAuthAttempt ? 15 : 180)) {
                res.statusCode = 429;
                res.end(JSON.stringify({ success: false, error: 'Too many requests. Please wait a minute and try again.' }));
                return;
              }
              if (email && !tenantMgmtActions.has(reqAction)) {
                const emailDomain = email.includes('@') ? `@${email.split('@')[1]}` : '';
                const matchedTenant = Array.from(devTenants.values()).find(
                  (t) => t.status === 'active' && t.allowed_domain.toLowerCase() === emailDomain
                );
                if (!matchedTenant) {
                  res.statusCode = 403;
                  res.end(JSON.stringify({
                    success: false,
                    error: 'Access restricted: Your email domain is not registered to an active onboarded organization. Contact your Administrator.'
                  }));
                  return;
                }
              }

              // -------------------------------------------------------------
              // 1. SEND 6-DIGIT OTP (Restricted to Provisioned Accounts)
              // -------------------------------------------------------------
              if (reqAction === 'send-otp') {
                if (!email) {
                  res.statusCode = 400;
                  res.end(JSON.stringify({ success: false, error: 'Corporate email is required.' }));
                  return;
                }

                // Strictly verify that user was created by an admin
                const user = devUsers.get(email);
                if (!user) {
                  res.statusCode = 404;
                  res.end(JSON.stringify({
                    success: false,
                    error: `Access Denied: Account not found for ${email}. Access is strictly restricted to employees provisioned by an Administrator in the Admin Portal.`
                  }));
                  return;
                }

                // Generate 6-digit numeric OTP
                const otp = String(Math.floor(100000 + Math.random() * 900000));
                devOtps.set(email, {
                  otp,
                  expiresAt: Date.now() + 10 * 60 * 1000 // 10 minutes expiry
                });

                // -----------------------------------------------------------------
                // OTP EMAIL DISPATCH (Supports 1. n8n Webhook, 2. SMTP, 3. Resend)
                // -----------------------------------------------------------------
                const smtpUser = process.env.SMTP_USER;
                const smtpPass = process.env.SMTP_PASS;
                const smtpHost = process.env.SMTP_HOST || 'smtp.hostinger.com';
                const smtpPort = parseInt(process.env.SMTP_PORT || '465', 10);
                const smtpSecure = process.env.SMTP_SECURE === 'true' || smtpPort === 465;

                const n8nWebhookBase = process.env.N8N_EMAIL_SERVICE_WEBHOOK_URL || 'https://n8n.srv1901759.hstgr.cloud/webhook/email-service';
                const n8nWebhook = `${n8nWebhookBase}?action=send_otp&type=send_otp`;
                const resendApiKey = process.env.RESEND_API_KEY;

                let mailSent = false;
                let deliveryMethod = 'none';

                // Method 1: Direct SMTP (Hostinger / Gmail / Outlook)
                if (smtpUser && smtpPass) {
                  try {
                    const transporter = nodemailer.createTransport({
                      host: smtpHost,
                      port: smtpPort,
                      secure: smtpSecure,
                      auth: { user: smtpUser, pass: smtpPass },
                    });

                    await transporter.sendMail({
                      from: process.env.SMTP_FROM || `"TGH IT Security" <${smtpUser}>`,
                      to: email,
                      subject: 'TGH HR Agent Analytics: Your 6-Digit OTP Code',
                      html: `
                        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px; background-color: #ffffff;">
                          <h2 style="color: #1e293b; margin: 0; text-align: center;">TechyGeekHub Enterprise Authentication</h2>
                          <p style="color: #64748b; font-size: 14px; text-align: center; margin-top: 4px;">6-Digit OTP Verification</p>
                          <p style="color: #334155; font-size: 14px; line-height: 1.6; margin-top: 20px;">Hello ${user.full_name},</p>
                          <p style="color: #334155; font-size: 14px; line-height: 1.6;">
                            Use the following one-time 6-digit OTP code to sign in to your HR Agent Analytics dashboard:
                          </p>
                          <div style="background-color: #f1f5f9; border-radius: 10px; padding: 20px; text-align: center; margin: 24px 0;">
                            <span style="font-family: monospace; font-size: 32px; font-weight: bold; letter-spacing: 6px; color: #2563eb;">
                              ${otp}
                            </span>
                          </div>
                          <p style="color: #64748b; font-size: 12px; line-height: 1.5;">
                            ⏱️ This code is valid for 10 minutes. Do not share this code with anyone.
                          </p>
                        </div>
                      `
                    });
                    mailSent = true;
                    deliveryMethod = 'smtp';
                    console.log(`[SMTP OTP] Sent 6-digit code to ${email}`);
                  } catch (err) {
                    console.error('[SMTP OTP Error]', err.message);
                  }
                }

                // Method 2: Resend REST API (if key provided)
                if (!mailSent && resendApiKey) {
                  try {
                    const resendRes = await fetch('https://api.resend.com/emails', {
                      method: 'POST',
                      headers: {
                        'Authorization': `Bearer ${resendApiKey}`,
                        'Content-Type': 'application/json'
                      },
                      body: JSON.stringify({
                        from: process.env.RESEND_FROM || 'TGH Security <onboarding@resend.dev>',
                        to: [email],
                        subject: 'TGH HR Agent Analytics: Your 6-Digit OTP Code',
                        html: `<h2>Your 6-Digit OTP: <strong>${otp}</strong></h2><p>Valid for 10 minutes.</p>`
                      })
                    });
                    if (resendRes.ok) {
                      mailSent = true;
                      deliveryMethod = 'resend';
                      console.log(`[Resend OTP] Sent 6-digit code to ${email}`);
                    }
                  } catch (err) {
                    console.error('[Resend OTP Error]', err.message);
                  }
                }

                // Method 3: n8n Webhook Dispatch (hits n8n which can send via Gmail/Outlook node)
                if (!mailSent && n8nWebhook) {
                  try {
                    const n8nRes = await fetch(n8nWebhook, {
                      method: 'POST',
                      headers: getDevEmailWebhookHeaders(),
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
                    if (n8nRes.ok) {
                      mailSent = true;
                      deliveryMethod = 'n8n_webhook';
                      console.log(`[n8n OTP Webhook] Dispatched OTP payload for ${email} to n8n`);
                    } else {
                      console.warn(`[n8n OTP Webhook] Rejected with HTTP ${n8nRes.status}. Set N8N_EMAIL_BASIC_USER / N8N_EMAIL_BASIC_PASS or SMTP_USER / SMTP_PASS in .env.`);
                    }
                  } catch (err) {
                    console.warn('[n8n OTP Webhook Error]', err.message);
                  }
                }

                if (!mailSent) {
                  console.log(`\n============================================================`);
                  console.log(`[TGH CORPORATE AUTHENTICATION OTP]`);
                  console.log(`Recipient: ${email} (${user.full_name} - ${user.role.toUpperCase()})`);
                  console.log(`>>> 6-DIGIT OTP CODE: ${otp} <<<`);
                  console.log(`Valid for 10 minutes. (Configure SMTP or n8n in .env for real delivery)`);
                  console.log(`============================================================\n`);
                }

                res.end(JSON.stringify({
                  success: true,
                  message: `A 6-digit verification code has been dispatched to ${email}.`,
                  email,
                  mail_sent: mailSent,
                  delivery_method: deliveryMethod,
                }));
                return;
              }

              // -------------------------------------------------------------
              // 2. VERIFY 6-DIGIT OTP
              // -------------------------------------------------------------
              if (reqAction === 'verify-otp') {
                const otp = (body.otp || '').trim();
                if (!email || !otp) {
                  res.statusCode = 400;
                  res.end(JSON.stringify({ success: false, error: 'Email and 6-digit OTP are required.' }));
                  return;
                }

                const record = devOtps.get(email);

                if (!record) {
                  res.statusCode = 400;
                  res.end(JSON.stringify({
                    success: false,
                    error: 'No active OTP request found for this email. Please request a new code.'
                  }));
                  return;
                }

                if (Date.now() > record.expiresAt) {
                  devOtps.delete(email);
                  res.statusCode = 400;
                  res.end(JSON.stringify({
                    success: false,
                    error: 'OTP code has expired. Please request a new code.'
                  }));
                  return;
                }

                if (record.otp !== otp) {
                  res.statusCode = 400;
                  res.end(JSON.stringify({
                    success: false,
                    error: 'Invalid or incorrect 6-digit OTP code.'
                  }));
                  return;
                }

                // OTP Validated!
                devOtps.delete(email);
                const user = devUsers.get(email);
                user.last_login = new Date().toISOString();

                console.log(`[AUTH SUCCESS] User logged in: ${user.full_name} (${user.email}, Role: ${user.role})`);

                const tenantRecord = devTenants.get(Number(user.tenant_id || 1));
                res.end(JSON.stringify({
                  success: true,
                  message: 'Verification successful',
                  user: {
                    id: user.id,
                    email: user.email,
                    full_name: user.full_name,
                    department: user.department,
                    role: user.role || 'technical',
                    tenant_id: user.tenant_id || 1,
                    company_name: tenantRecord?.company_name || 'TechyGeekHub',
                    logo_url: tenantRecord?.logo_url || null,
                    bot_display_name: tenantRecord?.bot_display_name || null,
                    welcome_message: tenantRecord?.welcome_message || null,
                    last_login: user.last_login,
                  },
                  token: 'dev_token_' + Date.now(),
                }));
                return;
              }

              // -------------------------------------------------------------
              // 3. ADMIN PORTAL: LIST USERS
              // -------------------------------------------------------------
              if (reqAction === 'list-users') {
                const filterTenantId = urlObj.searchParams.get('tenant_id') ? Number(urlObj.searchParams.get('tenant_id')) : null;
                const userList = Array.from(devUsers.values())
                  .filter(u => !filterTenantId || Number(u.tenant_id || 1) === filterTenantId)
                  .map(u => ({
                    id: u.id,
                    email: u.email,
                    full_name: u.full_name,
                    department: u.department,
                    role: u.role || 'technical',
                    tenant_id: u.tenant_id || 1,
                    created_at: u.created_at,
                    last_login: u.last_login,
                  }));

                res.end(JSON.stringify({ success: true, users: userList }));
                return;
              }

              // -------------------------------------------------------------
              // 4. ADMIN PORTAL: ADD NEW USER
              // -------------------------------------------------------------
              if (reqAction === 'add-user') {
                const fullName = (body.full_name || body.fullName || '').trim();
                const department = (body.department || 'Engineering & IT').trim();
                const rawRole = String(body.role || 'technical').toLowerCase();
                const role = ['admin', 'hr', 'technical'].includes(rawRole) ? rawRole : 'technical';

                if (!email || !fullName) {
                  res.statusCode = 400;
                  res.end(JSON.stringify({ success: false, error: 'Email and full name are required.' }));
                  return;
                }

                if (devUsers.has(email)) {
                  res.statusCode = 409;
                  res.end(JSON.stringify({ success: false, error: `User with email ${email} already exists.` }));
                  return;
                }

                const emailDom = email.includes('@') ? `@${email.split('@')[1]}` : '';
                const matchedTenant = Array.from(devTenants.values()).find(t => t.allowed_domain.toLowerCase() === emailDom);
                const resolvedTenantId = body.tenant_id ? Number(body.tenant_id) : (matchedTenant?.id || 1);

                const newUser = {
                  id: String(Date.now()),
                  email,
                  full_name: fullName,
                  department,
                  role,
                  tenant_id: resolvedTenantId,
                  created_at: new Date().toISOString(),
                  last_login: null,
                };
                devUsers.set(email, newUser);
                saveDevStore();

                console.log(`[ADMIN PORTAL] Provisioned new user: ${fullName} (${email}, Role: ${role})`);

                // Dispatch unified n8n email-service webhook with 30s deduplication cooldown
                const cleanEmail = email.toLowerCase().trim();
                const now = Date.now();
                const lastSent = devUserWebhookCooldown.get(cleanEmail) || 0;

                if (now - lastSent > 30000) {
                  devUserWebhookCooldown.set(cleanEmail, now);
                  const usernamePrefix = cleanEmail.includes('@') ? cleanEmail.split('@')[0] : cleanEmail;
                  await dispatchDevN8nWebhook('account_activation', {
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
                  console.log(`[DEV Webhook Deduplication] Skipping duplicate trigger for ${cleanEmail} (sent ${Math.round((now - lastSent) / 1000)}s ago)`);
                }

                res.end(JSON.stringify({
                  success: true,
                  message: `User ${fullName} has been successfully provisioned.`,
                  user: newUser,
                }));
                return;
              }

              // -------------------------------------------------------------
              // 5. ADMIN PORTAL: UPDATE USER ROLE
              // -------------------------------------------------------------
              if (reqAction === 'update-user-role') {
                const rawRole = String(body.role || 'technical').toLowerCase();
                const targetRole = ['admin', 'hr', 'technical'].includes(rawRole) ? rawRole : 'technical';
                const user = devUsers.get(email);
                if (!user) {
                  res.statusCode = 404;
                  res.end(JSON.stringify({ success: false, error: 'User not found.' }));
                  return;
                }

                const previousRole = user.role || 'technical';
                user.role = targetRole;
                devUsers.set(email, user);

                console.log(`[ADMIN PORTAL] Updated role for ${email} to ${targetRole}`);

                dispatchDevN8nWebhook('role_updated', {
                  event: 'ROLE_UPDATED',
                  username: email,
                  email,
                  name: user.full_name,
                  full_name: user.full_name,
                  department: user.department || 'Engineering & IT',
                  role: targetRole,
                  previous_role: previousRole,
                });

                res.end(JSON.stringify({
                  success: true,
                  message: `Role for ${user.full_name} updated to ${targetRole}.`,
                  user,
                }));
                return;
              }

              // -------------------------------------------------------------
              // 6. ADMIN PORTAL: DELETE USER
              // -------------------------------------------------------------
              if (reqAction === 'delete-user') {
                if (!devUsers.has(email)) {
                  res.statusCode = 404;
                  res.end(JSON.stringify({ success: false, error: 'User not found.' }));
                  return;
                }

                const deleted = devUsers.get(email);
                devUsers.delete(email);

                console.log(`[ADMIN PORTAL] Deleted user: ${deleted.full_name} (${email})`);

                dispatchDevN8nWebhook('user_deleted', {
                  event: 'USER_DELETED',
                  username: email,
                  email,
                  name: deleted.full_name,
                  full_name: deleted.full_name,
                  department: deleted.department || 'Engineering & IT',
                  role: deleted.role || 'technical',
                });

                res.end(JSON.stringify({
                  success: true,
                  message: `User ${deleted.full_name} has been removed.`,
                }));
                return;
              }

              // -------------------------------------------------------------
              // 7. ADMIN PORTAL: DELETE ALL EMPLOYEES (Preserves active admin)
              // -------------------------------------------------------------
              if (reqAction === 'delete-all-users') {
                const preserveEmail = (body.preserve_email || '').trim().toLowerCase();
                const deletedEmails = [];
                let preservedAdmin = null;

                for (const [key, u] of devUsers.entries()) {
                  if (preserveEmail && key === preserveEmail) {
                    preservedAdmin = {
                      email: u.email,
                      username: u.email,
                      name: u.full_name,
                      full_name: u.full_name,
                      department: u.department || 'Engineering & IT',
                      role: u.role || 'admin',
                    };
                  } else {
                    deletedEmails.push(u.email);
                    devUsers.delete(key);
                  }
                }

                console.log(`[ADMIN PORTAL] Deleted ${deletedEmails.length} employees (Preserved: ${preserveEmail || 'none'})`);

                dispatchDevN8nWebhook('delete_all_users', {
                  event: 'DELETE_ALL_USERS',
                  deleted_count: deletedEmails.length,
                  deleted_emails: deletedEmails,
                  preserved_admin: preservedAdmin,
                });

                res.end(JSON.stringify({
                  success: true,
                  deleted_count: deletedEmails.length,
                  message: `Removed ${deletedEmails.length} employee account(s).`,
                }));
                return;
              }

              // -------------------------------------------------------------
              // 8. ADMIN PORTAL: FULL SYNC DIRECTORY TO N8N DATA TABLE
              // -------------------------------------------------------------
              if (reqAction === 'sync-users') {
                const formattedUsers = Array.from(devUsers.values()).map((u) => ({
                  email: u.email,
                  username: u.email,
                  name: u.full_name,
                  full_name: u.full_name,
                  department: u.department || 'Engineering & IT',
                  role: u.role || 'technical',
                }));

                const hookResult = await dispatchDevN8nWebhook('sync_users', {
                  event: 'SYNC_USERS',
                  count: formattedUsers.length,
                  users: formattedUsers,
                });

                res.end(JSON.stringify({
                  success: true,
                  count: formattedUsers.length,
                  webhook_status: hookResult.status,
                  message: `Synced ${formattedUsers.length} employee record(s) to email directory.`,
                }));
                return;
              }

              // -------------------------------------------------------------
              // 9. MULTI-TENANT: LIST ONBOARDED CUSTOMERS / TENANTS
              // -------------------------------------------------------------
              if (reqAction === 'list-tenants') {
                const allUsers = Array.from(devUsers.values());
                const allConnectors = Array.from(devConnectors.values());
                const tenantList = Array.from(devTenants.values())
                  .map((t) => {
                    const tenantConnected = allConnectors.filter(
                      (c) => Number(c.tenant_id || 1) === Number(t.id) && c.status === 'connected'
                    );
                    return {
                      ...t,
                      user_count: allUsers.filter((u) => Number(u.tenant_id || 1) === Number(t.id)).length,
                      connector_count: tenantConnected.length,
                      connected_providers: [...new Set(tenantConnected.map((c) => c.provider).filter(Boolean))],
                    };
                  })
                  .sort((a, b) => b.id - a.id);

                res.end(JSON.stringify({ success: true, tenants: tenantList }));
                return;
              }

              // -------------------------------------------------------------
              // 9b. BULK PROVISION USERS (DEV)
              // -------------------------------------------------------------
              if (reqAction === 'bulk-add-users') {
                const rows = Array.isArray(body.users) ? body.users : [];
                const requestedTenantId = Number(body.tenant_id || 1);
                if (rows.length === 0) {
                  res.statusCode = 400;
                  res.end(JSON.stringify({ success: false, error: 'At least one user row is required.' }));
                  return;
                }

                const tenantObj = devTenants.get(requestedTenantId) || Array.from(devTenants.values()).find((t) => t.id === 1);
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
                  if (devUsers.has(rawEmail)) {
                    skippedCount++;
                    continue;
                  }
                  const emailDomain = `@${rawEmail.split('@')[1]}`;
                  const matchedTenant = tenantObj && tenantObj.allowed_domain.toLowerCase() === emailDomain
                    ? tenantObj
                    : Array.from(devTenants.values()).find((t) => t.status === 'active' && t.allowed_domain.toLowerCase() === emailDomain);

                  if (!matchedTenant) {
                    errors.push(`${rawEmail}: domain not registered to an active tenant`);
                    continue;
                  }

                  const newUser = {
                    id: nextDevUserId++,
                    full_name: fullName,
                    email: rawEmail,
                    department,
                    role,
                    tenant_id: matchedTenant.id,
                    company_name: matchedTenant.company_name,
                    created_at: new Date().toISOString(),
                    last_login: null,
                  };
                  devUsers.set(rawEmail, newUser);
                  addedCount++;
                }

                saveDevStore();
                res.end(JSON.stringify({
                  success: true,
                  addedCount,
                  skippedCount,
                  failedCount: errors.length,
                  errors,
                  message: `Bulk import finished: ${addedCount} added, ${skippedCount} already existed${errors.length ? `, ${errors.length} failed` : ''}.`,
                }));
                return;
              }

              // -------------------------------------------------------------
              // 10. MULTI-TENANT: ONBOARD NEW CUSTOMER / TENANT
              // -------------------------------------------------------------
              if (reqAction === 'add-tenant') {
                const companyName = (body.company_name || body.companyName || '').trim();
                const rawDomain = (body.allowed_domain || body.allowedDomain || '').trim().toLowerCase().replace(/^https?:\/\//, '').split('/')[0];
                const allowedDomain = rawDomain ? (rawDomain.startsWith('@') ? rawDomain : `@${rawDomain}`) : '';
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
                  res.statusCode = 400;
                  res.end(JSON.stringify({ success: false, error: 'Company Name and Corporate Email Domain are required.' }));
                  return;
                }
                if (!/^@[a-z0-9.-]+\.[a-z]{2,}$/i.test(allowedDomain)) {
                  res.statusCode = 400;
                  res.end(JSON.stringify({ success: false, error: 'Please enter a valid corporate domain (e.g. @acme.com).' }));
                  return;
                }
                if (primaryContactEmail && !primaryContactEmail.endsWith(allowedDomain)) {
                  res.statusCode = 400;
                  res.end(JSON.stringify({
                    success: false,
                    error: `Primary Admin Email (${primaryContactEmail}) must belong to the customer's domain (${allowedDomain}).`,
                  }));
                  return;
                }

                if (allowedDomain.toLowerCase() !== '@techygeekhub.com') {
                  const dupTenant = Array.from(devTenants.values()).find((t) => t.allowed_domain.toLowerCase() === allowedDomain);
                  if (dupTenant) {
                    res.statusCode = 409;
                    res.end(JSON.stringify({ success: false, error: `A customer with domain ${allowedDomain} is already onboarded.` }));
                    return;
                  }
                }

                const baseKey = companyName.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 48) || `tenant_${Date.now()}`;
                const keyExists = Array.from(devTenants.values()).some((t) => t.tenant_key === baseKey);
                const tenantKey = keyExists ? `${baseKey}_${Date.now().toString().slice(-4)}` : baseKey;
                const newTenantId = nextDevTenantId++;
                const newTenant = {
                  id: newTenantId,
                  tenant_key: tenantKey,
                  company_name: companyName,
                  allowed_domain: allowedDomain,
                  primary_contact_name: primaryContactName || null,
                  primary_contact_email: primaryContactEmail || null,
                  industry,
                  plan_tier: planTier,
                  logo_url: logoUrl,
                  bot_display_name: botDisplayName,
                  welcome_message: welcomeMessage,
                  pinecone_namespace: `tenant_${tenantKey}`,
                  n8n_folder_id: n8nFolderId,
                  status: 'active',
                  created_at: new Date().toISOString(),
                };
                devTenants.set(newTenantId, newTenant);
                saveDevStore();

                let provisionedAdmin = null;
                if (provisionAdmin && primaryContactEmail && primaryContactName && !devUsers.has(primaryContactEmail)) {
                  devUsers.set(primaryContactEmail, {
                    id: String(Date.now()),
                    email: primaryContactEmail,
                    full_name: primaryContactName,
                    department: 'Administration',
                    role: 'admin',
                    tenant_id: newTenantId,
                    created_at: new Date().toISOString(),
                    last_login: null,
                  });
                  saveDevStore();
                  provisionedAdmin = primaryContactEmail;
                  const usernamePrefix = primaryContactEmail.split('@')[0];
                  await dispatchDevN8nWebhook('account_activation', {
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

                res.end(JSON.stringify({
                  success: true,
                  message: provisionedAdmin
                    ? `Customer ${companyName} onboarded & activation email sent to ${provisionedAdmin}!`
                    : `Customer ${companyName} onboarded successfully!`,
                  tenant: { ...newTenant, user_count: provisionedAdmin ? 1 : 0 },
                  provisioned_admin: provisionedAdmin,
                }));
                return;
              }

              // -------------------------------------------------------------
              // 11. MULTI-TENANT: UPDATE TENANT DETAILS
              // -------------------------------------------------------------
              if (reqAction === 'update-tenant') {
                const tenantId = Number(body.id);
                const companyName = (body.company_name || body.companyName || '').trim();
                const primaryContactName = (body.primary_contact_name || body.primaryContactName || '').trim();
                const primaryContactEmail = (body.primary_contact_email || body.primaryContactEmail || '').trim().toLowerCase();
                const industry = (body.industry || 'Technology').trim();
                const planTier = (body.plan_tier || body.planTier || 'enterprise').trim().toLowerCase();
                const logoUrl = body.logo_url !== undefined ? ((body.logo_url || '').trim() || null) : undefined;
                const botDisplayName = body.bot_display_name !== undefined ? ((body.bot_display_name || '').trim() || null) : undefined;
                const welcomeMessage = body.welcome_message !== undefined ? ((body.welcome_message || '').trim() || null) : undefined;

                if (!tenantId || !devTenants.has(tenantId) || !companyName) {
                  res.statusCode = 400;
                  res.end(JSON.stringify({ success: false, error: 'Valid Tenant ID and Company Name are required.' }));
                  return;
                }
                const t = devTenants.get(tenantId);
                t.company_name = companyName;
                t.primary_contact_name = primaryContactName || null;
                t.primary_contact_email = primaryContactEmail || null;
                t.industry = industry;
                t.plan_tier = planTier;
                if (logoUrl !== undefined) t.logo_url = logoUrl;
                if (botDisplayName !== undefined) t.bot_display_name = botDisplayName;
                if (welcomeMessage !== undefined) t.welcome_message = welcomeMessage;
                devTenants.set(tenantId, t);
                saveDevStore();
                res.end(JSON.stringify({ success: true, message: `Customer "${companyName}" updated successfully.`, tenant: t }));
                return;
              }

              if (reqAction === 'get-tenant-settings') {
                const tenantId = Number(urlObj.searchParams.get('tenant_id') || body.tenant_id || 1);
                const t = devTenants.get(tenantId) || Array.from(devTenants.values()).find((x) => Number(x.id) === 1);
                if (!t) {
                  res.statusCode = 404;
                  res.end(JSON.stringify({ success: false, error: 'Tenant not found.' }));
                  return;
                }
                res.end(JSON.stringify({ success: true, tenant: t }));
                return;
              }

              if (reqAction === 'update-tenant-branding') {
                const tenantId = Number(body.id || body.tenant_id || 1);
                const t = devTenants.get(tenantId);
                if (!t) {
                  res.statusCode = 404;
                  res.end(JSON.stringify({ success: false, error: 'Tenant not found.' }));
                  return;
                }
                const companyName = (body.company_name || t.company_name || '').trim();
                if (!companyName) {
                  res.statusCode = 400;
                  res.end(JSON.stringify({ success: false, error: 'Company Name is required.' }));
                  return;
                }
                t.company_name = companyName;
                if (body.industry !== undefined) t.industry = String(body.industry || '').trim() || t.industry;
                if (body.primary_contact_name !== undefined) t.primary_contact_name = String(body.primary_contact_name || '').trim() || null;
                if (body.primary_contact_email !== undefined) t.primary_contact_email = String(body.primary_contact_email || '').trim().toLowerCase() || null;
                if (body.logo_url !== undefined) t.logo_url = String(body.logo_url || '').trim() || null;
                if (body.bot_display_name !== undefined) t.bot_display_name = String(body.bot_display_name || '').trim() || null;
                if (body.welcome_message !== undefined) t.welcome_message = String(body.welcome_message || '').trim() || null;
                if (body.monthly_token_budget !== undefined) t.monthly_token_budget = Number(body.monthly_token_budget) || 5000000;
                if (body.monthly_dollar_budget !== undefined) t.monthly_dollar_budget = Number(body.monthly_dollar_budget) || 50;
                if (body.primary_model !== undefined) t.primary_model = String(body.primary_model || '').trim() || 'models/gemini-2.5-pro';
                if (body.use_primary_as_fallback !== undefined) t.use_primary_as_fallback = Boolean(body.use_primary_as_fallback);
                if (body.fallback_model !== undefined) t.fallback_model = String(body.fallback_model || '').trim() || 'models/gemini-2.5-flash';
                if (body.stakeholder_emails !== undefined) t.stakeholder_emails = String(body.stakeholder_emails || '').trim();
                devTenants.set(tenantId, t);
                saveDevStore();
                res.end(JSON.stringify({ success: true, message: 'Workspace branding saved.', tenant: t }));
                return;
              }

              if (reqAction === 'check-tenant-budget') {
                const tenantId = Number(body.tenant_id || body.id || 1);
                const monthlyTokens = Number(body.monthly_tokens || 0);
                const monthlyCost = Number(body.monthly_cost || 0);
                const monthKey = new Date().toISOString().slice(0, 7);
                const t = devTenants.get(tenantId) || Array.from(devTenants.values()).find((x) => Number(x.id) === 1);
                if (!t) {
                  res.statusCode = 404;
                  res.end(JSON.stringify({ success: false, error: 'Tenant not found.' }));
                  return;
                }
                const tokenBudget = Number(t.monthly_token_budget || 5000000);
                const dollarBudget = Number(t.monthly_dollar_budget || 50);
                const fallbackModel = t.fallback_model || 'models/gemini-2.5-flash';
                const tokenPct = tokenBudget > 0 ? (monthlyTokens / tokenBudget) * 100 : 0;
                const dollarPct = dollarBudget > 0 ? (monthlyCost / dollarBudget) * 100 : 0;
                const maxPct = Math.max(tokenPct, dollarPct);

                let triggered80 = false;
                let triggered100 = false;
                let fallbackResult = null;
                const slug = String(t.tenant_key || t.company_name || 'tenant').toLowerCase().replace(/[^a-z0-9]+/g, '-');
                const alertWebhook = tenantId === 1
                  ? 'https://n8n.srv1901759.hstgr.cloud/webhook/quota-alert'
                  : `https://n8n.srv1901759.hstgr.cloud/webhook/${slug}-quota-alert`;

                if (maxPct >= 80 && t.budget_alert_80_sent_month !== monthKey) {
                  triggered80 = true;
                  t.budget_alert_80_sent_month = monthKey;
                  const msg80 = `⚠️ AI Budget 80% Warning (${t.company_name}): ${Math.round(maxPct)}% used (${monthlyTokens.toLocaleString()} / ${tokenBudget.toLocaleString()} tokens, $${monthlyCost.toFixed(2)} / $${dollarBudget.toFixed(2)}).`;
                  await fetch(alertWebhook, {
                    method: 'POST',
                    headers: getDevEmailWebhookHeaders(),
                    body: JSON.stringify({ event: 'TENANT_AI_BUDGET_80', tenant: t.company_name, summary: msg80 }),
                  }).catch(() => {});
                  const recipients = String(t.stakeholder_emails || t.primary_contact_email || '').trim();
                  if (recipients) {
                    await dispatchDevN8nWebhook('budget_alert', {
                      email: recipients,
                      company_name: t.company_name,
                      subject: `AI Budget 80% Warning — ${t.company_name}`,
                      summary: msg80,
                    });
                  }
                }

                if (maxPct >= 100 && t.budget_alert_100_sent_month !== monthKey) {
                  triggered100 = true;
                  t.budget_alert_100_sent_month = monthKey;
                  t.fallback_active = true;
                  fallbackResult = await applyTenantModelFallback(t, fallbackModel).catch((e) => ({ applied: false, error: e.message }));
                  const msg100 = `🚨 AI Budget 100% Reached (${t.company_name}): ${Math.round(maxPct)}% used. Automatic fallback to ${fallbackModel} ${fallbackResult?.applied ? 'activated' : 'triggered'}.`;
                  await fetch(alertWebhook, {
                    method: 'POST',
                    headers: getDevEmailWebhookHeaders(),
                    body: JSON.stringify({ event: 'TENANT_AI_BUDGET_100_FALLBACK', tenant: t.company_name, summary: msg100 }),
                  }).catch(() => {});
                  const recipients = String(t.stakeholder_emails || t.primary_contact_email || '').trim();
                  if (recipients) {
                    await dispatchDevN8nWebhook('budget_alert', {
                      email: recipients,
                      company_name: t.company_name,
                      subject: `AI Budget 100% Reached & Fallback Activated — ${t.company_name}`,
                      summary: msg100,
                    });
                  }
                }

                devTenants.set(tenantId, t);
                saveDevStore();
                res.end(JSON.stringify({
                  success: true,
                  month: monthKey,
                  maxPct: Math.round(maxPct),
                  triggered80,
                  triggered100,
                  fallbackActive: Boolean(t.fallback_active || triggered100),
                  fallbackModel,
                  fallbackResult,
                }));
                return;
              }

              // BFF PROXY: Analytics Feed (hides n8n URL & Basic Auth from browser)
              if (reqAction === 'n8n-analytics-feed') {
                const tenantName = urlObj.searchParams.get('tenant_name') || body.tenant_name || '';
                const baseFeed = 'https://n8n.srv1901759.hstgr.cloud/webhook/hr-agent-analytics-live';
                const params = new URLSearchParams();
                if (tenantName) params.set('tenant_name', String(tenantName).trim());
                params.set('_t', String(Date.now()));
                try {
                  const upstream = await fetch(`${baseFeed}?${params.toString()}`, {
                    method: 'GET',
                    headers: { ...getDevEmailWebhookHeaders(), Accept: 'application/json' },
                  });
                  const text = await upstream.text();
                  res.statusCode = upstream.status;
                  res.end(text || '[]');
                } catch (err) {
                  res.statusCode = 502;
                  res.end(JSON.stringify({ success: false, error: err.message }));
                }
                return;
              }

              // BFF PROXY: JIRA Status Sync
              if (reqAction === 'n8n-jira-sync') {
                try {
                  const upstream = await fetch('https://n8n.srv1901759.hstgr.cloud/webhook/sync-jira-ticket-status', {
                    method: 'POST',
                    headers: getDevEmailWebhookHeaders(),
                    body: JSON.stringify(body || {}),
                  });
                  const text = await upstream.text();
                  res.statusCode = upstream.status;
                  res.end(text || JSON.stringify({ success: upstream.ok }));
                } catch (err) {
                  res.statusCode = 502;
                  res.end(JSON.stringify({ success: false, error: err.message }));
                }
                return;
              }

              // BFF PROXY: Quota & Alert Webhook
              if (reqAction === 'n8n-quota-alert') {
                const targetUrl = String(body.webhook_url || '').trim() || 'https://n8n.srv1901759.hstgr.cloud/webhook/quota-alert';
                try {
                  const upstream = await fetch(targetUrl, {
                    method: 'POST',
                    headers: getDevEmailWebhookHeaders(),
                    body: JSON.stringify(body.payload || body),
                  });
                  const text = await upstream.text();
                  res.statusCode = upstream.status;
                  res.end(JSON.stringify({ success: upstream.ok, status: upstream.status, body: text }));
                } catch (err) {
                  res.statusCode = 502;
                  res.end(JSON.stringify({ success: false, error: err.message }));
                }
                return;
              }

              // BFF PROXY: Test n8n Connectivity
              if (reqAction === 'n8n-test-connection') {
                const base = String(body.baseUrl || process.env.N8N_BASE_URL || 'https://n8n.srv1901759.hstgr.cloud').replace(/\/+$/, '');
                const key = String(body.apiKey || process.env.N8N_API_KEY || '').trim();
                const start = Date.now();
                try {
                  const upstream = await fetch(`${base}/api/v1/workflows?limit=1`, {
                    headers: { 'X-N8N-API-KEY': key, Accept: 'application/json' },
                  });
                  const data = await upstream.json().catch(() => ({}));
                  if (!upstream.ok) {
                    res.statusCode = upstream.status;
                    res.end(JSON.stringify({ success: false, error: data?.message || `HTTP ${upstream.status}` }));
                    return;
                  }
                  res.end(JSON.stringify({ success: true, latencyMs: Date.now() - start, message: `Connected (${Date.now() - start}ms)`, data }));
                } catch (err) {
                  res.statusCode = 502;
                  res.end(JSON.stringify({ success: false, error: err.message }));
                }
                return;
              }

              // ADMIN AUDIT TRAIL: List & Log
              if (reqAction === 'list-admin-audit-logs') {
                const tid = Number(urlObj.searchParams.get('tenant_id') || body.tenant_id || 0);
                const logs = tid ? devAdminAuditLogs.filter((l) => Number(l.tenant_id) === tid) : devAdminAuditLogs;
                res.end(JSON.stringify({ success: true, logs: logs.slice(0, 200) }));
                return;
              }

              if (reqAction === 'log-admin-action') {
                recordDevAdminAudit({
                  tenant_id: body.tenant_id || 1,
                  actor_email: body.actor_email || 'admin',
                  actor_name: body.actor_name || 'Admin',
                  action_type: body.action_type || 'config_updated',
                  target_resource: body.target_resource || '',
                  before_value: body.before_value ?? null,
                  after_value: body.after_value ?? null,
                  ip_address: String(clientIp),
                });
                res.end(JSON.stringify({ success: true }));
                return;
              }

              // -------------------------------------------------------------
              // 12. MULTI-TENANT: UPDATE TENANT STATUS
              // -------------------------------------------------------------
              if (reqAction === 'update-tenant-status') {
                const tenantId = Number(body.id);
                const status = body.status === 'suspended' ? 'suspended' : 'active';
                if (!tenantId || !devTenants.has(tenantId)) {
                  res.statusCode = 404;
                  res.end(JSON.stringify({ success: false, error: 'Tenant not found.' }));
                  return;
                }
                if (tenantId === 1 && status === 'suspended') {
                  res.statusCode = 400;
                  res.end(JSON.stringify({ success: false, error: 'Primary platform tenant cannot be suspended.' }));
                  return;
                }
                const t = devTenants.get(tenantId);
                t.status = status;
                devTenants.set(tenantId, t);
                res.end(JSON.stringify({ success: true, message: `Tenant status updated to ${status}.` }));
                return;
              }

              // -------------------------------------------------------------
              // 12. MULTI-TENANT: DELETE TENANT
              // -------------------------------------------------------------
              if (reqAction === 'delete-tenant') {
                const tenantId = Number(body.id);
                if (!tenantId || !devTenants.has(tenantId)) {
                  res.statusCode = 404;
                  res.end(JSON.stringify({ success: false, error: 'Tenant not found.' }));
                  return;
                }
                if (tenantId === 1) {
                  res.statusCode = 400;
                  res.end(JSON.stringify({ success: false, error: 'Primary platform tenant cannot be deleted.' }));
                  return;
                }
                for (const [k, u] of devUsers.entries()) {
                  if (u.tenant_id === tenantId) devUsers.delete(k);
                }
                devTenants.delete(tenantId);
                for (const [ck, c] of devConnectors.entries()) {
                  if (Number(c.tenant_id) === tenantId) devConnectors.delete(ck);
                }
                res.end(JSON.stringify({ success: true, message: 'Customer tenant and its associated users removed.' }));
                return;
              }

              // -------------------------------------------------------------
              // 13. STAGE 2: LIST TENANT CONNECTORS (DEV)
              // -------------------------------------------------------------
              if (reqAction === 'list-connectors') {
                const tenantId = Number(urlObj.searchParams.get('tenant_id') || body.tenant_id || 1);
                const category = (urlObj.searchParams.get('category') || body.category || '').trim();
                const list = Array.from(devConnectors.values())
                  .filter((c) => Number(c.tenant_id) === tenantId && (!category || c.category === category))
                  .sort((a, b) => b.id - a.id);

                res.end(JSON.stringify({
                  success: true,
                  connectors: list,
                  n8n_api_ready: Boolean(process.env.N8N_API_KEY),
                }));
                return;
              }

              // -------------------------------------------------------------
              // 14. STAGE 2: SAVE CONNECTOR (DEV)
              // -------------------------------------------------------------
              if (reqAction === 'save-connector') {
                const existingId = body.id ? Number(body.id) : null;
                const tenantId = Number(body.tenant_id || 1);
                const category = (body.category || '').trim();
                const provider = (body.provider || '').trim().toLowerCase();
                const authMode = (body.auth_mode || 'api_key').trim().toLowerCase();
                const targetResource = (body.target_resource || '').trim();
                const configSummary = (body.config_summary || '').trim();
                const credentialData = {
                  ...(body.credential_data || {}),
                  ...(targetResource ? { target_resource: targetResource } : {}),
                };

                if (!category || !provider) {
                  res.statusCode = 400;
                  res.end(JSON.stringify({ success: false, error: 'Category and provider are required.' }));
                  return;
                }

                try {
                  await verifyConnectorCredentials(provider, authMode, credentialData);
                } catch (verifyErr) {
                  res.statusCode = 401;
                  res.end(JSON.stringify({ success: false, error: verifyErr.message }));
                  return;
                }

                const tenant = devTenants.get(tenantId) || { id: tenantId, company_name: 'TechyGeekHub', pinecone_namespace: 'tenant_techygeekhub' };
                const existing = existingId ? devConnectors.get(existingId) : null;

                const folderId = tenant.n8n_folder_id || existing?.n8n_folder_id || null;

                let credResult = {
                  credentialName: buildTenantResourceName(tenant.company_name, provider.toUpperCase()),
                  credentialType: resolveN8nCredentialType(provider, authMode),
                  n8nCredentialId: existing?.n8n_credential_id || null,
                  mode: 'local_saved',
                };
                try {
                  credResult = existing?.n8n_credential_id
                    ? await updateTenantCredential(existing.n8n_credential_id, tenant, { provider, authMode, credentialData })
                    : await createTenantCredential(tenant, { provider, authMode, credentialData });
                } catch (credErr) {
                  console.warn('[DEV n8n Credential Warning]', credErr.message);
                  if (isN8nApiConfigured()) {
                    res.statusCode = 400;
                    res.end(JSON.stringify({ success: false, error: `n8n Credential Error: ${credErr.message}` }));
                    return;
                  }
                }

                const clonedWfId = existing?.n8n_workflow_id || null;

                const connId = existing ? existing.id : nextDevConnectorId++;
                const record = {
                  id: connId,
                  tenant_id: tenantId,
                  category,
                  provider,
                  credential_name: credResult.credentialName,
                  auth_mode: authMode,
                  target_resource: targetResource || null,
                  config_summary: configSummary || null,
                  n8n_credential_id: credResult.n8nCredentialId,
                  n8n_folder_id: folderId,
                  n8n_workflow_id: clonedWfId,
                  status: credResult.n8nCredentialId ? 'connected' : 'configured_pending_sync',
                  last_synced_at: existing?.last_synced_at || null,
                  created_at: existing?.created_at || new Date().toISOString(),
                  updated_at: new Date().toISOString(),
                };
                devConnectors.set(connId, record);
                saveDevStore();

                res.end(JSON.stringify({
                  success: true,
                  connector: record,
                  n8n_api_ready: isN8nApiConfigured(),
                  message: credResult.n8nCredentialId
                    ? `${existing ? 'Updated' : 'Created'} ${credResult.credentialName} in n8n.`
                    : `Saved ${credResult.credentialName} locally (add N8N_API_KEY to .env to push live to n8n).`,
                }));
                return;
              }

              // -------------------------------------------------------------
              // 15. STAGE 2: DELETE CONNECTOR (DEV)
              // -------------------------------------------------------------
              if (reqAction === 'delete-connector') {
                const connId = Number(body.id || urlObj.searchParams.get('id'));
                const tenantId = Number(body.tenant_id || urlObj.searchParams.get('tenant_id') || 1);
                const existing = devConnectors.get(connId);
                if (existing && Number(existing.tenant_id) === tenantId) {
                  if (existing.n8n_credential_id) {
                    await deleteTenantCredential(existing.n8n_credential_id);
                  }
                  devConnectors.delete(connId);
                  saveDevStore();
                }
                res.end(JSON.stringify({ success: true, message: 'Connector disconnected and removed.' }));
                return;
              }

              // -------------------------------------------------------------
              // 16. STAGE 2: SYNC CONNECTOR (DEV)
              // -------------------------------------------------------------
              if (reqAction === 'sync-connector') {
                const connId = Number(body.id || urlObj.searchParams.get('id'));
                const existing = devConnectors.get(connId);
                if (existing) {
                  existing.last_synced_at = new Date().toISOString();
                  devConnectors.set(connId, existing);
                  saveDevStore();
                }
                res.end(JSON.stringify({ success: true, message: 'Connector sync completed.' }));
                return;
              }

              if (reqAction === 'browse-connector-files') {
                const connId = Number(body.id || urlObj.searchParams.get('id'));
                const folderId = String(body.folder_id || urlObj.searchParams.get('folder_id') || '').trim();
                const existing = devConnectors.get(connId);
                if (!existing) {
                  res.statusCode = 404;
                  res.end(JSON.stringify({ success: false, error: 'Connector not found.' }));
                  return;
                }
                try {
                  const listing = await browseConnectorFiles(existing, folderId);
                  res.end(JSON.stringify({ success: true, ...listing }));
                } catch (err) {
                  res.statusCode = 400;
                  res.end(JSON.stringify({ success: false, error: err.message }));
                }
                return;
              }

              if (reqAction === 'sync-selected-files') {
                const connId = Number(body.id || urlObj.searchParams.get('id'));
                const tenantId = Number(body.tenant_id || urlObj.searchParams.get('tenant_id') || 1);
                const files = Array.isArray(body.files) ? body.files : [];
                const existing = devConnectors.get(connId);
                const tenant = devTenants.get(tenantId) || { id: tenantId, company_name: 'TechyGeekHub' };
                if (!existing) {
                  res.statusCode = 404;
                  res.end(JSON.stringify({ success: false, error: 'Connector not found.' }));
                  return;
                }
                try {
                  const cleanSelected = files.map((f) => ({
                    id: f.id,
                    name: f.name,
                    mimeType: f.mimeType || '',
                    parentFolderId: f.parentFolderId || 'root',
                  }));
                  const fileListText = cleanSelected.map((f) => f.name).slice(0, 3).join(', ') + (cleanSelected.length > 3 ? ` +${cleanSelected.length - 3} more` : '');
                  existing.selected_files = cleanSelected;
                  const subTag = existing.subdomain ? ` • ${existing.subdomain}.sharepoint.com` : '';
                  existing.config_summary = `${existing.provider} (${existing.auth_mode}${subTag}) • Selected: ${fileListText}`;
                  existing.last_synced_at = new Date().toISOString();
                  devConnectors.set(connId, existing);
                  saveDevStore();

                  let result = { mode: 'local_saved', syncedCount: cleanSelected.length, message: `Saved ${cleanSelected.length} selected file(s).` };
                  try {
                    result = await syncSelectedFilesToPinecone(tenant, existing, files);
                  } catch (n8nErr) {
                    result.warning = n8nErr.message;
                  }
                  res.end(JSON.stringify({ success: true, selected_files: cleanSelected, ...result }));
                } catch (err) {
                  res.statusCode = 400;
                  res.end(JSON.stringify({ success: false, error: err.message }));
                }
                return;
              }

              // -------------------------------------------------------------
              // 17. STAGE 3: DEPLOY & ACTIVATE ALL 4 TENANT WORKFLOWS (DEV)
              // -------------------------------------------------------------
              if (reqAction === 'deploy-workspace') {
                const tenantId = Number(body.tenant_id || urlObj.searchParams.get('tenant_id') || 1);
                const tenant = devTenants.get(tenantId);
                if (!tenant) {
                  res.statusCode = 404;
                  res.end(JSON.stringify({ success: false, error: 'Customer tenant not found.' }));
                  return;
                }
                try {
                  const allTenantConnectors = Array.from(devConnectors.values())
                    .filter((c) => Number(c.tenant_id) === tenantId)
                    .sort((a, b) => b.id - a.id);
                  const selectedIds = Array.isArray(body.selected_connector_ids)
                    ? new Set(body.selected_connector_ids.map((id) => Number(id)))
                    : null;
                  const tenantConnectors = selectedIds && selectedIds.size > 0
                    ? allTenantConnectors.filter((c) => selectedIds.has(Number(c.id)) || c.category === 'hrms')
                    : allTenantConnectors;
                  const deployment = await deployTenantWorkflows(tenant, tenantConnectors);
                  if (deployment.folderId) {
                    tenant.n8n_folder_id = deployment.folderId;
                    tenant.deployed_workflows = deployment.workflows;
                    devTenants.set(tenantId, tenant);
                    saveDevStore();
                  }
                  res.end(JSON.stringify({
                    success: true,
                    ...deployment,
                    message: `Deployed ${deployment.workflows.length} workflows into ${deployment.folderName}!`,
                  }));
                } catch (err) {
                  res.statusCode = 500;
                  res.end(JSON.stringify({ success: false, error: err.message }));
                }
                return;
              }

              // -------------------------------------------------------------
              // 18. GOOGLE DRIVE OAUTH2 POPUP START (DEV)
              // -------------------------------------------------------------
              if (reqAction === 'entra-oauth-start') {
                dotenv.config({ override: true });
                const clientId = (process.env.AZURE_AD_CLIENT_ID || process.env.AZURE_CLIENT_ID || '').trim();
                const clientSecret = (process.env.AZURE_AD_CLIENT_SECRET || process.env.AZURE_CLIENT_SECRET || '').trim();
                const azureTenantId = (process.env.AZURE_AD_TENANT_ID || process.env.AZURE_TENANT_ID || 'common').trim() || 'common';
                if (!clientId || !clientSecret) {
                  res.statusCode = 400;
                  res.end(JSON.stringify({
                    success: false,
                    error: 'Microsoft Entra ID SSO is not configured yet. Add AZURE_AD_CLIENT_ID and AZURE_AD_CLIENT_SECRET in .env, or sign in using 6-digit Email OTP.',
                  }));
                  return;
                }
                const origin = (body.origin || 'http://localhost:5173').replace(/\/+$/, '');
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
                res.end(JSON.stringify({ success: true, authUrl, redirectUri }));
                return;
              }

              if (reqAction === 'microsoft-oauth-start') {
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
                const origin = (body.origin || 'http://localhost:5173').replace(/\/+$/, '');
                const redirectUri = `${origin}/api/oauth/microsoft/callback`;

                if ((msProvider === 'sharepoint' && !subdomain) || !clientId || !clientSecret) {
                  res.statusCode = 400;
                  res.end(JSON.stringify({
                    success: false,
                    error: msProvider === 'teams'
                      ? 'Azure Tenant ID, Teams App Client ID, and Client Secret are required.'
                      : 'SharePoint Subdomain, Client ID, and Client Secret are required.',
                  }));
                  return;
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
                res.end(JSON.stringify({ success: true, authUrl, redirectUri }));
                return;
              }

              if (reqAction === 'list-slack-channels') {
                const connId = Number(body.id || urlObj.searchParams.get('id') || 0);
                const token = String(body.token || body.secret || '').trim();
                try {
                  if (connId) {
                    const existing = devConnectors.get(connId);
                    if (!existing) {
                      res.statusCode = 404;
                      res.end(JSON.stringify({ success: false, error: 'Slack connector not found.' }));
                      return;
                    }
                    const channels = await browseSlackChannels(existing);
                    res.end(JSON.stringify({ success: true, channels }));
                    return;
                  }
                  if (!token) {
                    res.statusCode = 400;
                    res.end(JSON.stringify({ success: false, error: 'Slack connector ID or Bot Token is required.' }));
                    return;
                  }
                  const slRes = await fetch(
                    'https://slack.com/api/conversations.list?types=public_channel,private_channel&exclude_archived=true&limit=200',
                    { headers: { Authorization: `Bearer ${token}` } }
                  );
                  const slData = await slRes.json().catch(() => ({}));
                  if (!slData.ok) {
                    res.statusCode = 400;
                    res.end(JSON.stringify({ success: false, error: `Slack API error: ${slData.error || 'invalid_auth'}` }));
                    return;
                  }
                  const channels = (slData.channels || []).map((ch) => ({
                    id: ch.id,
                    name: ch.name,
                    is_private: Boolean(ch.is_private),
                  }));
                  res.end(JSON.stringify({ success: true, channels }));
                } catch (err) {
                  res.statusCode = 400;
                  res.end(JSON.stringify({ success: false, error: err.message }));
                }
                return;
              }

              if (reqAction === 'test-rag-chat') {
                const tenantId = Number(body.tenant_id || urlObj.searchParams.get('tenant_id') || 1);
                const question = String(body.question || '').trim();
                const userName = String(body.user_name || '').trim();
                const userEmail = String(body.user_email || '').trim();
                const tenant = devTenants.get(tenantId) || { id: tenantId, company_name: 'TechyGeekHub' };
                try {
                  const result = await runTenantSandboxQuery(tenant, question, userName, userEmail);
                  res.end(JSON.stringify({ success: true, ...result }));
                } catch (err) {
                  res.statusCode = 400;
                  res.end(JSON.stringify({ success: false, error: err.message }));
                }
                return;
              }

              if (reqAction === 'generate-policy-draft') {
                const tenantId = Number(body.tenant_id || urlObj.searchParams.get('tenant_id') || 1);
                const question = String(body.question || '').trim();
                const topic = String(body.topic || 'General HR Policies').trim();
                const occurrences = Number(body.occurrences || 1);
                const sampleAnswer = String(body.sample_answer || '').trim();
                const tenant = devTenants.get(tenantId) || { id: tenantId, company_name: 'TechyGeekHub' };
                const connectors = Array.from(devConnectors.values()).filter(
                  (c) => Number(c.tenant_id) === tenantId && c.category === 'llm'
                );
                try {
                  const draft = await generatePolicyGapDraft(tenant, { question, topic, occurrences, sampleAnswer, connectors });
                  res.end(JSON.stringify({ success: true, ...draft }));
                } catch (err) {
                  res.statusCode = 400;
                  res.end(JSON.stringify({ success: false, error: err.message }));
                }
                return;
              }

              if (reqAction === 'publish-policy-draft') {
                const tenantId = Number(body.tenant_id || urlObj.searchParams.get('tenant_id') || 1);
                const connectorId = Number(body.connector_id || 0);
                const folderId = String(body.folder_id || '').trim();
                const fileName = String(body.file_name || '').trim();
                const content = String(body.content || '').trim();
                const question = String(body.question || '').trim();
                const actorEmail = String(body.actor_email || 'hr-admin').trim();
                const actorName = String(body.actor_name || 'HR Admin').trim();
                const tenant = devTenants.get(tenantId) || { id: tenantId, company_name: 'TechyGeekHub' };
                const connector = devConnectors.get(connectorId);
                if (!connector || Number(connector.tenant_id) !== tenantId) {
                  res.statusCode = 404;
                  res.end(JSON.stringify({ success: false, error: 'Selected knowledge source connector not found.' }));
                  return;
                }
                try {
                  const published = await publishPolicyDraftToConnector(tenant, connector, { fileName, content, folderId });
                  recordDevAdminAudit({
                    tenant_id: tenantId,
                    actor_email: actorEmail,
                    actor_name: actorName,
                    action_type: 'publish_policy_draft',
                    target_resource: published?.file?.name || fileName,
                    before_value: question ? `Gap: ${question.slice(0, 120)}` : 'Policy Gap',
                    after_value: `${connector.provider} (${published.mode})`,
                    ip_address: String(clientIp),
                  });
                  res.end(JSON.stringify({ success: true, ...published }));
                } catch (err) {
                  res.statusCode = 400;
                  res.end(JSON.stringify({ success: false, error: err.message }));
                }
                return;
              }

              if (reqAction === 'save-slack-channel') {
                const connId = Number(body.id || urlObj.searchParams.get('id'));
                const channel = String(body.channel || '').trim();
                const existing = devConnectors.get(connId);
                if (!existing || !channel) {
                  res.statusCode = 400;
                  res.end(JSON.stringify({ success: false, error: 'Connector ID and Slack channel are required.' }));
                  return;
                }
                existing.target_resource = channel;
                existing.config_summary = `Slack (bot_token) • Channel: ${channel}`;
                existing.updated_at = new Date().toISOString();
                devConnectors.set(connId, existing);
                saveDevStore();
                res.end(JSON.stringify({ success: true, channel, message: `Bound Slack channel ${channel} successfully.` }));
                return;
              }

              if (reqAction === 'list-provider-models') {
                const provider = String(body.provider || '').trim();
                const secret = String(body.secret || body.apiKey || '').trim();
                if (!provider || !secret) {
                  res.statusCode = 400;
                  res.end(JSON.stringify({ success: false, error: 'Provider and API key are required to load live models.' }));
                  return;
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
                  res.end(JSON.stringify({ success: true, models }));
                } catch (err) {
                  res.statusCode = 400;
                  res.end(JSON.stringify({ success: false, error: err.message }));
                }
                return;
              }

              if (reqAction === 'google-oauth-start') {
                const tenantId = Number(body.tenant_id || 1);
                const existingId = body.id ? Number(body.id) : null;
                const folderId = (body.folder_id || '').trim();
                const clientId = (body.client_id || process.env.GOOGLE_OAUTH_CLIENT_ID || '').trim();
                const clientSecret = (body.client_secret || process.env.GOOGLE_OAUTH_CLIENT_SECRET || '').trim();
                const origin = (body.origin || 'http://localhost:5173').replace(/\/+$/, '');
                const redirectUri = `${origin}/api/oauth/google/callback`;

                if (!clientId || !clientSecret) {
                  res.statusCode = 400;
                  res.end(JSON.stringify({ success: false, error: 'Google OAuth2 Client ID and Client Secret are required.' }));
                  return;
                }

                const state = `g_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
                pendingGoogleOAuth.set(state, { tenantId, existingId, folderId, clientId, clientSecret, redirectUri, createdAt: Date.now() });
                const authUrl = buildGoogleOAuthUrl({ clientId, redirectUri, state });
                res.end(JSON.stringify({ success: true, authUrl, redirectUri }));
                return;
              }

              if (reqAction === 'signup') {
                const fullName = body.fullName || body.full_name || 'TGH Employee';
                const department = body.department || 'Human Resources (HR)';

                if (!email || !password || !fullName) {
                  res.statusCode = 400;
                  res.end(JSON.stringify({ success: false, error: 'Please complete all required fields.' }));
                  return;
                }

                if (devUsers.has(email)) {
                  res.statusCode = 409;
                  res.end(JSON.stringify({ success: false, error: 'An account with this email already exists. Please sign in instead.' }));
                  return;
                }

                const userObj = {
                  id: String(Date.now()),
                  email,
                  full_name: fullName,
                  department,
                  password,
                  created_at: new Date().toISOString(),
                  last_login: new Date().toISOString(),
                };
                devUsers.set(email, userObj);

                res.end(JSON.stringify({
                  success: true,
                  message: 'Registration successful! (Saved to Hostinger MySQL table)',
                  user: {
                    id: userObj.id,
                    email: userObj.email,
                    full_name: userObj.full_name,
                    department: userObj.department,
                  },
                  token: 'dev_token_' + Math.random().toString(36).substring(2),
                }));
                return;
              }

              if (reqAction === 'login') {
                if (!email || !password) {
                  res.statusCode = 400;
                  res.end(JSON.stringify({ success: false, error: 'Please enter both your work email and password.' }));
                  return;
                }

                let user = devUsers.get(email);
                // In dev mode, auto-provision if not found to facilitate immediate testing
                if (!user) {
                  user = {
                    id: String(Date.now()),
                    email,
                    full_name: email.split('@')[0].replace('.', ' ').replace(/(^\w|\s\w)/g, (m) => m.toUpperCase()),
                    department: 'Human Resources (HR)',
                    password,
                    must_reset_password: false,
                    last_login: new Date().toISOString(),
                  };
                  devUsers.set(email, user);
                } else if (user.password !== password) {
                  res.statusCode = 401;
                  res.end(JSON.stringify({ success: false, error: 'Invalid email or password. Please verify your credentials.' }));
                  return;
                }

                user.last_login = new Date().toISOString();

                res.end(JSON.stringify({
                  success: true,
                  message: 'Login successful',
                  user: {
                    id: user.id,
                    email: user.email,
                    full_name: user.full_name,
                    department: user.department,
                    last_login: user.last_login,
                    must_reset_password: Boolean(user.must_reset_password),
                  },
                  token: 'dev_token_' + Math.random().toString(36).substring(2),
                }));
                return;
              }

              // Forgot password / Request Temporary Password
              if (reqAction === 'forgot-password' || reqAction === 'reset-password') {
                const tempPassword = 'TGH-' + Math.floor(100000 + Math.random() * 900000);
                let user = devUsers.get(email);
                if (!user) {
                  user = {
                    id: String(Date.now()),
                    email,
                    full_name: email.split('@')[0].replace('.', ' ').replace(/(^\w|\s\w)/g, (m) => m.toUpperCase()),
                    department: 'Human Resources (HR)',
                    password: tempPassword,
                    must_reset_password: true,
                    last_login: new Date().toISOString(),
                  };
                } else {
                  user.password = tempPassword;
                  user.must_reset_password = true;
                }
                devUsers.set(email, user);

                // Check for live SMTP configuration
                const smtpUser = process.env.SMTP_USER;
                const smtpPass = process.env.SMTP_PASS;
                const smtpHost = process.env.SMTP_HOST || 'smtp.hostinger.com';
                const smtpPort = parseInt(process.env.SMTP_PORT || '465', 10);
                const smtpSecure = process.env.SMTP_SECURE === 'true' || smtpPort === 465;

                let mailSent = false;
                let mailNotice = '';

                if (smtpUser && smtpPass) {
                  try {
                    const transporter = nodemailer.createTransport({
                      host: smtpHost,
                      port: smtpPort,
                      secure: smtpSecure,
                      auth: { user: smtpUser, pass: smtpPass },
                    });

                    await transporter.sendMail({
                      from: process.env.SMTP_FROM || `"TGH IT Security" <${smtpUser}>`,
                      to: email,
                      subject: 'TGH HR Agent Analytics: Your Temporary Password',
                      html: `
                        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px; background-color: #ffffff;">
                          <div style="text-align: center; margin-bottom: 20px;">
                            <h2 style="color: #1e293b; margin: 0;">TechyGeekHub HR Agent Analytics</h2>
                            <p style="color: #64748b; font-size: 14px; margin-top: 4px;">Self-Service Password Recovery</p>
                          </div>
                          <p style="color: #334155; font-size: 14px; line-height: 1.6;">Hello,</p>
                          <p style="color: #334155; font-size: 14px; line-height: 1.6;">
                            A temporary password was requested for your corporate account (<strong>${email}</strong>).
                          </p>
                          <p style="color: #334155; font-size: 14px; line-height: 1.6;">
                            Please use the following one-time temporary password to sign in:
                          </p>
                          <div style="background-color: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 16px; text-align: center; margin: 24px 0;">
                            <span style="font-family: monospace; font-size: 24px; font-weight: bold; letter-spacing: 2px; color: #2563eb;">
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
                    });
                    mailSent = true;
                    console.log(`\n[SMTP SUCCESS] Delivered real email to: ${email} via ${smtpHost}`);
                  } catch (err) {
                    console.error(`\n[SMTP ERROR] Could not dispatch to ${email}:`, err.message);
                    mailNotice = ` (SMTP error: ${err.message})`;
                  }
                } else {
                  console.log(`\n============================================================`);
                  console.log(`[SMTP CONFIGURATION REQUIRED FOR REAL EMAIL DELIVERY]`);
                  console.log(`To deliver emails to ${email}, configure SMTP in .env:`);
                  console.log(`  SMTP_HOST=smtp.hostinger.com`);
                  console.log(`  SMTP_PORT=465`);
                  console.log(`  SMTP_USER=your-email@techygeekhub.com`);
                  console.log(`  SMTP_PASS=your-email-password`);
                  console.log(`------------------------------------------------------------`);
                  console.log(`[LOCAL DEV TESTING ONLY - GENERATED CODE]: ${tempPassword}`);
                  console.log(`============================================================\n`);
                }

                res.end(JSON.stringify({
                  success: true,
                  message: mailSent 
                    ? `A temporary password has been delivered to your email (${email}).`
                    : `A temporary password request was processed for ${email}.${mailNotice}`,
                  smtp_live: mailSent,
                  user: {
                    email: user.email,
                    must_reset_password: true,
                  },
                }));
                return;
              }

              // Change / Reset Password after login with temporary password
              if (reqAction === 'change-password') {
                const newPassword = body.newPassword || body.password;
                if (!newPassword || newPassword.length < 6) {
                  res.statusCode = 400;
                  res.end(JSON.stringify({ success: false, error: 'New password must be at least 6 characters long.' }));
                  return;
                }

                let user = devUsers.get(email);
                if (user) {
                  user.password = newPassword;
                  user.must_reset_password = false;
                  devUsers.set(email, user);
                }

                res.end(JSON.stringify({
                  success: true,
                  message: 'Your password has been successfully updated and saved in the database!',
                  user: {
                    ...(user || {}),
                    email,
                    must_reset_password: false,
                  },
                }));
                return;
              }

              res.statusCode = 400;
              res.end(JSON.stringify({ success: false, error: 'Unknown action' }));
            } catch (err) {
              res.statusCode = 500;
              res.end(JSON.stringify({ success: false, error: err.message }));
            }
          });
          return;
        }

        // Quota Pre-Flight Gate API endpoint (/api/quota.php or /api/quota)
        if (urlObj.pathname === '/api/quota.php' || urlObj.pathname === '/api/quota') {
          res.setHeader('Content-Type', 'application/json');
          res.setHeader('Access-Control-Allow-Origin', '*');
          res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
          res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

          if (req.method === 'OPTIONS') {
            res.statusCode = 200;
            res.end();
            return;
          }

          const action = urlObj.searchParams.get('action') || 'check';

          let bodyText = '';
          req.on('data', (chunk) => { bodyText += chunk; });
          req.on('end', async () => {
            try {
              const body = bodyText ? JSON.parse(bodyText) : {};
              const reqAction = action || body.action || 'check';
              const userParam = (urlObj.searchParams.get('user') || body.user || '').trim().replace(/^["']|["']$/g, '');
              const emailParam = (urlObj.searchParams.get('email') || body.email || '').trim().replace(/^["']|["']$/g, '');

              if (!userParam && !emailParam && (reqAction === 'get-config' || reqAction === 'config' || reqAction === 'tokens' || reqAction === 'get-tokens' || reqAction === 'limits')) {
                res.end(JSON.stringify({
                  success: true,
                  dailyTokenLimit: devQuotaConfig.dailyTokenLimit,
                  dailyMessageLimit: devQuotaConfig.dailyMessageLimit,
                  alertIntervalHours: devQuotaConfig.alertIntervalHours,
                  teamsWebhookUrl: devQuotaConfig.teamsWebhookUrl,
                  config: devQuotaConfig,
                }));
                return;
              }

              if (reqAction === 'set-config') {
                if (body.dailyMessageLimit !== undefined) devQuotaConfig.dailyMessageLimit = Number(body.dailyMessageLimit);
                if (body.dailyTokenLimit !== undefined) devQuotaConfig.dailyTokenLimit = Number(body.dailyTokenLimit);
                if (body.alertIntervalHours !== undefined) devQuotaConfig.alertIntervalHours = Number(body.alertIntervalHours);
                if (body.teamsWebhookUrl) devQuotaConfig.teamsWebhookUrl = String(body.teamsWebhookUrl);
                res.end(JSON.stringify({ success: true, message: 'Quota config saved', config: devQuotaConfig }));
                return;
              }

              if (reqAction === 'reset-user') {
                const emp = (body.employeeName || urlObj.searchParams.get('user') || '').trim();
                const empEmail = (body.employeeEmail || urlObj.searchParams.get('email') || '').trim();
                if (emp) {
                  devQuotaConfig.resets[emp.toLowerCase()] = {
                    employeeName: emp,
                    email: empEmail,
                    resetAt: new Date().toISOString(),
                    timestamp: Date.now(),
                  };
                }
                res.end(JSON.stringify({ success: true, message: `Quota for ${emp} reset to 0` }));
                return;
              }

              if (reqAction === 'reset-all') {
                devQuotaConfig.globalResetAt = new Date().toISOString();
                devQuotaConfig.resets = {};
                res.end(JSON.stringify({ success: true, message: 'All quotas reset to 0' }));
                return;
              }

              // Check action or User tokens usage (Pre-flight gate for n8n/Teams bot)
              if (reqAction === 'check' || reqAction === 'tokens' || reqAction === 'usage' || userParam || emailParam) {
                const emailParam = (urlObj.searchParams.get('email') || body.email || '').trim();

                if (!userParam && !emailParam) {
                  res.statusCode = 400;
                  res.end(JSON.stringify({ allowed: true, error: 'User identifier required' }));
                  return;
                }

                // Fetch latest audit logs from n8n live feed
                let logs = [];
                try {
                  const feedRes = await fetch('https://n8n.srv1901759.hstgr.cloud/webhook/hr-agent-analytics-live', {
                    headers: { 'Accept': 'application/json' },
                  });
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

                // Find user-specific reset timestamp strictly for this user
                let empResetTime = 0;
                for (const [key, resetObj] of Object.entries(devQuotaConfig.resets || {})) {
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
                const globalResetTime = devQuotaConfig.globalResetAt ? new Date(devQuotaConfig.globalResetAt).getTime() : 0;

                (logs || []).forEach(log => {
                  const logName = String(log.NAME || log.name || log.EmployeeName || '').toLowerCase();
                  const logEmail = String(log.EMAIL || log.email || '').toLowerCase();
                  const matches = (targetName && (logName.includes(targetName) || targetName.includes(logName))) ||
                                  (targetEmail && logEmail === targetEmail);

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

                const msgLimit = devQuotaConfig.dailyMessageLimit;
                const tknLimit = devQuotaConfig.dailyTokenLimit;

                const queriesExceeded = (msgLimit > 0 && todayQueries >= msgLimit);
                const tokensExceeded = (tknLimit > 0 && todayTokens >= tknLimit);
                const isExceeded = queriesExceeded || tokensExceeded;

                const queryPct = msgLimit > 0 ? Math.round((todayQueries / msgLimit) * 100) : 0;
                const tokenPct = tknLimit > 0 ? Math.round((todayTokens / tknLimit) * 100) : 0;
                const isNearLimit = !isExceeded && (queryPct >= 85 || tokenPct >= 85);

                if (isExceeded) {
                  const limitDesc = queriesExceeded ? `${todayQueries}/${msgLimit} questions` : `${todayTokens.toLocaleString()} / ${tknLimit.toLocaleString()} tokens`;
                  res.end(JSON.stringify({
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
                  }));
                  return;
                }

                res.end(JSON.stringify({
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
                }));
                return;
              }

              res.statusCode = 400;
              res.end(JSON.stringify({ success: false, error: 'Unknown quota action' }));
            } catch (err) {
              res.statusCode = 500;
              res.end(JSON.stringify({ success: false, error: err.message }));
            }
          });
          return;
        }

        next();
      });

      // 2. n8n CORS Proxy
      server.middlewares.use('/api/proxy', async (req, res) => {
        try {
          const urlObj = new URL(req.url, 'http://localhost:5173');
          const targetUrl = urlObj.searchParams.get('url');

          if (!targetUrl) {
            res.statusCode = 400;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: 'Missing target url parameter' }));
            return;
          }

          // Forward headers from client, notably X-N8N-API-KEY
          const headers = { ...req.headers };
          delete headers.host;
          delete headers.origin;
          delete headers.referer;

          // Perform server-side fetch without any CORS restrictions
          const upstreamRes = await fetch(targetUrl, {
            method: req.method,
            headers: {
              ...headers,
              'User-Agent': 'HR-Agent-UI-Proxy/1.0',
            },
          });

          // Set CORS headers so the local browser client is 100% satisfied
          res.statusCode = upstreamRes.status;
          res.setHeader('Access-Control-Allow-Origin', '*');
          res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
          res.setHeader('Access-Control-Allow-Headers', '*');
          
          const contentType = upstreamRes.headers.get('content-type');
          if (contentType) {
            res.setHeader('Content-Type', contentType);
          }

          const arrayBuffer = await upstreamRes.arrayBuffer();
          res.end(Buffer.from(arrayBuffer));
        } catch (error) {
          console.error('[CORS Proxy Error]', error.message);
          res.statusCode = 502;
          res.setHeader('Access-Control-Allow-Origin', '*');
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ error: error.message }));
        }
      });
    },
  };
}

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react(), devApiPlugin()],
  server: {
    port: 5173,
    host: true,
    proxy: {
      '/n8n-proxy': {
        target: 'https://n8n.srv1901759.hstgr.cloud',
        changeOrigin: true,
        secure: false,
        rewrite: (path) => path.replace(/^\/n8n-proxy/, ''),
      },
    },
  },
});
