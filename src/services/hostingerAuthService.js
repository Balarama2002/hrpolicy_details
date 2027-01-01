/**
 * Hostinger MySQL & OTP Authentication Service for TechyGeekHub
 * Connects directly to the backend (/api/auth.php or configured Hostinger VPS URL)
 */

import { validateCorporateEmailFormat } from '../utils/validation';

const SESSION_STORAGE_KEY = 'tgh_hostinger_user_session';
const BACKEND_URL_KEY = 'tgh_hostinger_backend_url';

export function getBackendBaseUrl() {
  const explicitUrl = localStorage.getItem(BACKEND_URL_KEY) || import.meta.env.VITE_HOSTINGER_API_URL;
  if (explicitUrl) return explicitUrl.trim();
  const apiBase = import.meta.env.VITE_API_BASE_URL;
  if (apiBase) return `${String(apiBase).trim().replace(/\/+$/, '')}/api/auth`;
  return '/api/auth.php';
}

export function getBackendOrigin() {
  const base = getBackendBaseUrl();
  if (/^https?:\/\//i.test(base)) {
    try {
      return new URL(base).origin;
    } catch {
      return '';
    }
  }
  return '';
}

export function getQuotaBaseUrl() {
  const origin = getBackendOrigin();
  return origin ? `${origin}/api/quota` : '/api/quota.php';
}

export function setBackendBaseUrl(url) {
  if (url) {
    localStorage.setItem(BACKEND_URL_KEY, url.trim());
  } else {
    localStorage.removeItem(BACKEND_URL_KEY);
  }
}

function getApiEndpoint(action, queryParams = {}) {
  const base = getBackendBaseUrl();
  const sep = base.includes('?') ? '&' : '?';
  const extra = Object.entries(queryParams || {})
    .filter(([, v]) => v !== null && v !== undefined && v !== '')
    .map(([k, v]) => `&${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join('');
  return `${base}${sep}action=${encodeURIComponent(action)}${extra}`;
}

/**
 * Robust JSON request helper that catches non-JSON/404 responses from static hosts
 */
async function requestApi(action, options = {}, queryParams = {}) {
  const url = getApiEndpoint(action, queryParams);
  let response;

  try {
    response = await fetch(url, options);
  } catch (networkErr) {
    throw new Error(
      `Network Error: Cannot connect to backend API at "${url}". Ensure your Hostinger server or local dev server is running.`
    );
  }

  const contentType = response.headers.get('content-type') || '';
  let data;

  if (contentType.includes('application/json')) {
    try {
      data = await response.json();
    } catch (parseErr) {
      throw new Error('Malformed JSON received from backend API.');
    }
  } else {
    const raw = await response.text();
    if (response.status === 404) {
      throw new Error(
        `Backend API endpoint not found on this domain (404). Please ensure the backend server is running and routes are configured.`
      );
    }
    if (response.status >= 500 || raw.includes('<!DOCTYPE') || raw.includes('<html')) {
      const match = raw.match(/<pre[^>]*>([\s\S]*?)<\/pre>/i) || raw.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
      const extracted = match ? match[1].replace(/<[^>]+>/g, '').trim() : '';
      throw new Error(
        `Backend Server Error (${response.status})${extracted ? ': ' + extracted.slice(0, 100) : '. Database may be initializing. Please refresh in a few moments.'}`
      );
    }
    throw new Error(`Unexpected response (${response.status}): ${raw.slice(0, 120)}`);
  }

  if (!response.ok || !data.success) {
    throw new Error(data.error || `Request failed with status ${response.status}`);
  }

  return data;
}

export const hostingerAuthService = {
  /**
   * Retrieves currently cached session from localStorage
   */
  getSession() {
    try {
      const data = localStorage.getItem(SESSION_STORAGE_KEY);
      if (!data) return null;
      return JSON.parse(data);
    } catch (e) {
      console.warn('Failed to parse cached session:', e);
      return null;
    }
  },

  /**
   * Stores session into localStorage
   */
  setSession(user, token) {
    try {
      localStorage.setItem(
        SESSION_STORAGE_KEY,
        JSON.stringify({ user, token, timestamp: Date.now() })
      );
    } catch (e) {
      console.warn('Failed to save session:', e);
    }
  },

  /**
   * Clears cached session
   */
  clearSession() {
    try {
      localStorage.removeItem(SESSION_STORAGE_KEY);
    } catch (e) {
      console.warn('Failed to clear session:', e);
    }
  },

  /**
   * Sends a 6-digit OTP to the employee's corporate email.
   * Only succeeds if the account was provisioned by an Administrator.
   * @param {string} emailOrUsername 
   */
  async sendOtp(emailOrUsername) {
    let clean = (emailOrUsername || '').trim().toLowerCase();
    if (!clean.includes('@')) {
      clean = `${clean}@techygeekhub.com`;
    }

    const domainErr = validateCorporateEmailFormat(clean);
    if (domainErr) {
      throw new Error(domainErr);
    }

    return await requestApi('send-otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: clean }),
    });
  },

  /**
   * Verifies the 6-digit OTP and logs the user in
   * @param {string} email 
   * @param {string} otp 
   */
  async verifyOtp(email, otp) {
    let cleanEmail = (email || '').trim().toLowerCase();
    if (!cleanEmail.includes('@')) {
      cleanEmail = `${cleanEmail}@techygeekhub.com`;
    }

    const cleanOtp = (otp || '').trim();
    if (!cleanOtp || cleanOtp.length !== 6) {
      throw new Error('Please enter a valid 6-digit OTP code.');
    }

    const data = await requestApi('verify-otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: cleanEmail, otp: cleanOtp }),
    });

    this.setSession(data.user, data.token);
    return data;
  },

  /**
   * Signs in a user using legacy email + password (backward compatibility)
   */
  async signIn(email, password) {
    const cleanEmail = (email || '').trim().toLowerCase();
    const domainErr = validateCorporateEmailFormat(cleanEmail);
    if (domainErr) throw new Error(domainErr);

    const data = await requestApi('login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: cleanEmail, password }),
    });

    this.setSession(data.user, data.token);
    return data;
  },

  /**
   * ADMIN PORTAL: Lists all provisioned users
   */
  async listUsers(tenantId = null) {
    const res = await requestApi('list-users', {
      method: 'GET',
      headers: { 'Content-Type': 'application/json' },
    }, tenantId ? { tenant_id: tenantId } : {});
    return Array.isArray(res) ? res : (res?.users || []);
  },

  /**
   * ADMIN PORTAL: Provisions a new corporate user
   * @param {Object} userData 
   */
  async addUser(userData) {
    const email = (userData.email || '').trim().toLowerCase();
    const formatErr = validateCorporateEmailFormat(email);
    if (formatErr) throw new Error(formatErr);

    const res = await requestApi('add-user', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email,
        full_name: userData.full_name || userData.fullName,
        department: userData.department || 'Engineering & IT',
        role: userData.role || 'technical',
        tenant_id: userData.tenant_id || undefined,
      }),
    });

    return res.user || res;
  },

  /**
   * ADMIN PORTAL: Updates role of an existing employee (admin vs technical)
   * @param {string} email 
   * @param {'admin'|'technical'} role 
   */
  async updateUserRole(email, role) {
    return await requestApi('update-user-role', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, role }),
    });
  },

  /**
   * ADMIN PORTAL: Deletes/removes a user
   * @param {string} email 
   */
  async deleteUser(email) {
    return await requestApi('delete-user', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    });
  },

  /**
   * ADMIN PORTAL: Deletes all employees except the active admin
   * @param {string} preserveEmail
   */
  async deleteAllUsers(preserveEmail) {
    return await requestApi('delete-all-users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ preserve_email: preserveEmail || '' }),
    });
  },

  /**
   * ADMIN PORTAL: Triggers full directory sync with backend webhook
   */
  async syncUsers() {
    return await requestApi('sync-users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
  },

  /**
   * ADMIN PORTAL: Bulk provisions multiple users
   */
  async bulkAddUsers(users, tenantId = 1) {
    return await requestApi('bulk-add-users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ users, tenant_id: tenantId }),
    });
  },

  /**
   * AUTH: Starts Microsoft Entra ID SSO OAuth2 popup flow
   */
  async startEntraOAuth(origin = '') {
    return await requestApi('entra-oauth-start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ origin: origin || (typeof window !== 'undefined' ? window.location.origin : '') }),
    });
  },

  /**
   * SANDBOX: Tests tenant RAG VectorSearch directly from the UI
   */
  async testSandboxChat(question, tenantId = 1, userName = '', userEmail = '') {
    return await requestApi('test-rag-chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question, tenant_id: tenantId, user_name: userName, user_email: userEmail }),
    });
  },

  /**
   * MULTI-TENANT: Lists all onboarded customer organizations
   */
  async listTenants() {
    const res = await requestApi('list-tenants', {
      method: 'GET',
      headers: { 'Content-Type': 'application/json' },
    });
    return Array.isArray(res) ? res : (res?.tenants || []);
  },

  /**
   * MULTI-TENANT: Onboards a new customer organization
   * @param {Object} tenantData
   */
  async addTenant(tenantData) {
    return await requestApi('add-tenant', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(tenantData),
    });
  },

  /**
   * MULTI-TENANT: Updates customer details
   */
  async updateTenant(tenantData) {
    return await requestApi('update-tenant', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(tenantData),
    });
  },

  async getTenantSettings(tenantId = 1) {
    return await requestApi('get-tenant-settings', { method: 'GET' }, { tenant_id: tenantId });
  },

  async updateTenantBranding(payload) {
    return await requestApi('update-tenant-branding', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  async checkTenantBudget(tenantId = 1, monthlyTokens = 0, monthlyCost = 0) {
    return await requestApi('check-tenant-budget', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tenant_id: tenantId,
        monthly_tokens: monthlyTokens,
        monthly_cost: monthlyCost,
      }),
    });
  },

  async listAdminAuditLogs(tenantId = 0) {
    return await requestApi('list-admin-audit-logs', { method: 'GET' }, tenantId ? { tenant_id: tenantId } : {});
  },

  async logAdminAction(payload) {
    return await requestApi('log-admin-action', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  /**
   * MULTI-TENANT: Updates customer status (active | suspended)
   */
  async updateTenantStatus(id, status) {
    return await requestApi('update-tenant-status', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, status }),
    });
  },

  /**
   * MULTI-TENANT: Removes a customer tenant
   */
  async deleteTenant(id) {
    return await requestApi('delete-tenant', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id }),
    });
  },

  /**
   * STAGE 2: Lists configured connectors for a tenant
   */
  async listConnectors(tenantId, category = '') {
    const params = { tenant_id: tenantId || 1 };
    if (category) params.category = category;
    const res = await requestApi('list-connectors', {
      method: 'GET',
      headers: { 'Content-Type': 'application/json' },
    }, params);
    return res;
  },

  /**
   * STAGE 2: Saves & provisions a tenant-named connector
   */
  async saveConnector(connectorPayload) {
    return await requestApi('save-connector', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(connectorPayload),
    });
  },

  /**
   * STAGE 2: Disconnects a connector
   */
  async deleteConnector(id, tenantId) {
    return await requestApi('delete-connector', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, tenant_id: tenantId || 1 }),
    });
  },

  /**
   * STAGE 2: Triggers sync on a connector
   */
  async syncConnector(id, tenantId) {
    return await requestApi('sync-connector', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, tenant_id: tenantId || 1 }),
    });
  },

  /**
   * Lists folders and files from a connected Google Drive / SharePoint source
   */
  async browseConnectorFiles(id, tenantId, folderId = '') {
    return await requestApi('browse-connector-files', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, tenant_id: tenantId || 1, folder_id: folderId }),
    });
  },

  /**
   * Sends selected files to the tenant's n8n ingestion workflow for Pinecone indexing
   */
  async syncSelectedFiles(id, tenantId, files = []) {
    return await requestApi('sync-selected-files', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, tenant_id: tenantId || 1, files }),
    });
  },

  /**
   * STAGE 3: Deploys & activates all 4 tenant workflows into the tenant's n8n folder
   */
  async deployWorkspace(tenantId, selectedConnectorIds = null) {
    return await requestApi('deploy-workspace', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tenant_id: tenantId || 1,
        ...(Array.isArray(selectedConnectorIds) ? { selected_connector_ids: selectedConnectorIds } : {}),
      }),
    });
  },

  /**
   * Starts Google Drive OAuth2 popup flow
   */
  async startGoogleOAuth(payload) {
    return await requestApi('google-oauth-start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  /**
   * Starts Microsoft SharePoint OAuth2 popup flow
   */
  async startMicrosoftOAuth(payload) {
    return await requestApi('microsoft-oauth-start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  /**
   * Fetches available Slack channels from a connected Slack workspace
   */
  async listSlackChannels(id, tenantId) {
    return await requestApi('list-slack-channels', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, tenant_id: tenantId || 1 }),
    });
  },

  /**
   * Saves the selected Slack channel on an already-connected Slack connector
   */
  async saveSlackChannel(id, tenantId, channel) {
    return await requestApi('save-slack-channel', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, tenant_id: tenantId || 1, channel }),
    });
  },

  /**
   * Fetches live available models from an LLM / Embedding provider API key
   */
  async listProviderModels(provider, apiKey) {
    return await requestApi('list-provider-models', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider, secret: apiKey }),
    });
  },

  /**
   * Tests connection
   */
  async testConnection() {
    try {
      const response = await fetch('/api/test.php');
      const data = await response.json();
      return data;
    } catch (e) {
      return { connected: false, error: e.message };
    }
  },
};
