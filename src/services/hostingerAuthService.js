/**
 * Hostinger MySQL & OTP Authentication Service for TechyGeekHub
 * Connects directly to the backend (/api/auth.php or configured Hostinger VPS URL)
 */

import { validateCompanyEmail } from '../utils/validation';

const SESSION_STORAGE_KEY = 'tgh_hostinger_user_session';
const BACKEND_URL_KEY = 'tgh_hostinger_backend_url';

export function getBackendBaseUrl() {
  return (
    localStorage.getItem(BACKEND_URL_KEY) ||
    import.meta.env.VITE_HOSTINGER_API_URL ||
    '/api/auth.php'
  );
}

export function setBackendBaseUrl(url) {
  if (url) {
    localStorage.setItem(BACKEND_URL_KEY, url.trim());
  } else {
    localStorage.removeItem(BACKEND_URL_KEY);
  }
}

function getApiEndpoint(action) {
  const base = getBackendBaseUrl();
  const sep = base.includes('?') ? '&' : '?';
  return `${base}${sep}action=${encodeURIComponent(action)}`;
}

/**
 * Robust JSON request helper that catches non-JSON/404 responses from static hosts
 */
async function requestApi(action, options = {}) {
  const url = getApiEndpoint(action);
  let response;

  const headers = new Headers(options.headers || {});
  try {
    const rawSession = localStorage.getItem(SESSION_STORAGE_KEY);
    const parsedSession = rawSession ? JSON.parse(rawSession) : null;
    if (parsedSession?.token && !headers.has('Authorization')) {
      headers.set('Authorization', `Bearer ${parsedSession.token}`);
    }
  } catch {}

  try {
    response = await fetch(url, { ...options, headers });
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

    const domainErr = validateCompanyEmail(clean);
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
    const domainErr = validateCompanyEmail(cleanEmail);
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
   * Verifies the cached session token with the backend and refreshes authoritative user role/profile.
   */
  async verifySession() {
    const data = await requestApi('verify-session', {
      method: 'GET',
      headers: { 'Content-Type': 'application/json' },
    });
    if (data?.user) {
      const cached = this.getSession();
      this.setSession(data.user, cached?.token || '');
    }
    return data;
  },

  /**
   * ADMIN PORTAL: Lists all provisioned users
   */
  async listUsers() {
    const res = await requestApi('list-users', {
      method: 'GET',
      headers: { 'Content-Type': 'application/json' },
    });
    return Array.isArray(res) ? res : (res?.users || []);
  },

  /**
   * ADMIN PORTAL: Provisions a new corporate user
   * @param {Object} userData 
   */
  async addUser(userData) {
    const email = (userData.email || '').trim().toLowerCase();
    const domainErr = validateCompanyEmail(email);
    if (domainErr) throw new Error(domainErr);

    const res = await requestApi('add-user', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email,
        full_name: userData.full_name || userData.fullName,
        department: userData.department || 'Engineering & IT',
        role: userData.role || 'technical',
      }),
    });

    return res.user || res;
  },

  /**
   * ADMIN PORTAL: Bulk provisions multiple corporate users from CSV
   * @param {Array<Object>} users
   */
  async bulkAddUsers(users) {
    const payload = (users || []).map((u) => {
      let email = (u.email || '').trim().toLowerCase();
      if (email && !email.includes('@')) {
        email = `${email}@techygeekhub.com`;
      }
      return {
        email,
        full_name: (u.full_name || u.fullName || '').trim(),
        department: (u.department || 'Engineering & IT').trim() || 'Engineering & IT',
        role: (u.role || 'technical').trim().toLowerCase() === 'admin' ? 'admin' : 'technical',
      };
    });

    return await requestApi('bulk-add-users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ users: payload }),
    });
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
   * ADMIN PORTAL: Updates full_name, department, and role of an existing employee
   * @param {string} email
   * @param {{ full_name: string, department: string, role: 'admin'|'technical' }} updates
   */
  async updateUser(email, updates) {
    return await requestApi('update-user', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email,
        full_name: (updates.full_name || '').trim(),
        department: (updates.department || 'Engineering & IT').trim() || 'Engineering & IT',
        role: updates.role === 'admin' ? 'admin' : 'technical',
      }),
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
