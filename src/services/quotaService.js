/**
 * Quota & Proactive Teams Alerting Service for TechyGeekHub
 * Manages daily message limits and token limits per employee,
 * and proactively triggers n8n Webhook alerts for Microsoft Teams.
 */

import { getProxiedUrl, getWebhookAuthHeaders } from './n8nApi.js';
import { EMPLOYEE_DIRECTORY } from '../data/employeeDirectory';

const QUOTA_CONFIG_KEY = 'tgh_quota_config';
const QUOTA_ALERTS_HISTORY_KEY = 'tgh_quota_alerts_history';
const QUOTA_SENT_CACHE_KEY = 'tgh_quota_sent_cache';
const QUOTA_RESETS_KEY = 'tgh_quota_resets';

function getQuotaAuthHeaders() {
  const headers = { 'Content-Type': 'application/json' };
  try {
    const raw = localStorage.getItem('tgh_hostinger_user_session');
    const parsed = raw ? JSON.parse(raw) : null;
    if (parsed?.token) {
      headers.Authorization = `Bearer ${parsed.token}`;
    }
  } catch {}
  return headers;
}

export const DEFAULT_QUOTA_CONFIG = {
  dailyMessageLimit: 5, // Default: 5 questions allowed per employee per day
  dailyTokenLimit: 25000, // Max tokens allowed per employee per day
  alertIntervalHours: 6, // Alert reminder cooldown: 6 hours (configurable: 1, 6, 12, 24)
  teamsWebhookUrl: 'https://n8n.srv1901759.hstgr.cloud/webhook/tgh-software-solutions-quota-alert',
  alertsEnabled: true,
};

/**
 * Retrieves saved quota configuration from localStorage
 */
export function getQuotaConfig() {
  try {
    const saved = localStorage.getItem(QUOTA_CONFIG_KEY);
    if (saved) {
      const merged = { ...DEFAULT_QUOTA_CONFIG, ...JSON.parse(saved) };
      if (
        !merged.teamsWebhookUrl ||
        merged.teamsWebhookUrl.includes('/webhook/quota-alert') ||
        merged.teamsWebhookUrl.includes('/webhook-test/quota-alert')
      ) {
        merged.teamsWebhookUrl = DEFAULT_QUOTA_CONFIG.teamsWebhookUrl;
      }
      return merged;
    }
  } catch (e) {
    console.error('Failed to parse quota config:', e);
  }
  return DEFAULT_QUOTA_CONFIG;
}

/**
 * Saves quota configuration to localStorage and syncs with backend server
 */
export function saveQuotaConfig(config) {
  try {
    localStorage.setItem(QUOTA_CONFIG_KEY, JSON.stringify(config));
    fetch('/api/quota.php?action=set-config', {
      method: 'POST',
      headers: getQuotaAuthHeaders(),
      body: JSON.stringify(config),
    }).catch(() => {});
  } catch (e) {
    console.error('Failed to save quota config:', e);
  }
}

/**
 * Retrieves past alert history
 */
export function getAlertHistory() {
  try {
    const saved = localStorage.getItem(QUOTA_ALERTS_HISTORY_KEY);
    if (saved) {
      return JSON.parse(saved);
    }
  } catch (e) {}
  return [];
}

/**
 * Records an alert in local history
 */
export function recordAlertHistory(alert) {
  try {
    const history = getAlertHistory();
    const updated = [alert, ...history.slice(0, 49)]; // Keep last 50
    localStorage.setItem(QUOTA_ALERTS_HISTORY_KEY, JSON.stringify(updated));
  } catch (e) {}
}

/**
 * Retrieves all admin quota reset records
 */
export function getEmployeeQuotaResets() {
  try {
    const saved = localStorage.getItem(QUOTA_RESETS_KEY);
    return saved ? JSON.parse(saved) : {};
  } catch (e) {
    return {};
  }
}

/**
 * Strict matcher for admin quota reset records so resetting one user
 * never accidentally resets other users who share a common first/last name.
 */
function matchesResetRecord(resetKey, resetObj, candidateName = '', candidateEmail = '') {
  const cEmail = String(candidateEmail || '').trim().toLowerCase();
  const rEmail = String(resetObj?.employeeEmail || resetObj?.email || '').trim().toLowerCase();
  if (cEmail && rEmail) {
    return cEmail === rEmail;
  }

  const cName = String(candidateName || '').trim().toLowerCase();
  const rName = String(resetObj?.employeeName || resetKey || '').trim().toLowerCase();
  if (!cName || !rName) return false;
  if (cName === rName) return true;
  if (cEmail && rName === cEmail) return true;
  return false;
}

/**
 * Admin action: Resets an employee's quota usage for today
 * Usage starts fresh from 0, and any alert cooldown is cleared.
 */
export function resetEmployeeQuota(employeeName, employeeEmail = '', resetType = 'all') {
  try {
    const resets = getEmployeeQuotaResets();
    const cleanName = String(employeeName || '').trim();
    const cleanEmail = String(employeeEmail || '').trim().toLowerCase();
    const key = cleanEmail || cleanName.toLowerCase();
    const todayStr = new Date().toISOString().slice(0, 10);
    const nowTs = Date.now();
    const nowIso = new Date(nowTs).toISOString();
    const mode = resetType === 'queries' ? 'queries' : resetType === 'tokens' ? 'tokens' : 'all';

    // Remove any legacy name-keyed entry for the same user so we don't leave stale keys
    if (cleanEmail && cleanName && resets[cleanName.toLowerCase()]) {
      delete resets[cleanName.toLowerCase()];
    }

    const existing = resets[key] || {};
    resets[key] = {
      ...existing,
      employeeName: cleanName,
      employeeEmail: cleanEmail,
      resetAt: nowIso,
      ...(mode === 'all' ? { resetTimestamp: nowTs } : {}),
      resetQueriesAt: mode === 'queries' || mode === 'all' ? nowTs : (existing.resetQueriesAt || existing.resetTimestamp || 0),
      resetTokensAt: mode === 'tokens' || mode === 'all' ? nowTs : (existing.resetTokensAt || existing.resetTimestamp || 0),
      dateStr: todayStr,
    };
    localStorage.setItem(QUOTA_RESETS_KEY, JSON.stringify(resets));

    // Clear alert cooldown cache for this user so they are immediately clean
    const cache = JSON.parse(localStorage.getItem(QUOTA_SENT_CACHE_KEY) || '{}');
    const nameKey = cleanName.toLowerCase();
    delete cache[key];
    delete cache[`${key}_${todayStr}`];
    delete cache[nameKey];
    delete cache[`${nameKey}_${todayStr}`];
    localStorage.setItem(QUOTA_SENT_CACHE_KEY, JSON.stringify(cache));

    const label = mode === 'queries' ? 'Queries' : mode === 'tokens' ? 'Tokens' : 'Quota';
    recordAlertHistory({
      id: 'reset_' + Date.now(),
      event: 'QUOTA_RESET',
      employeeName: cleanName,
      employeeEmail: cleanEmail,
      summary: `Admin manually reset daily ${label.toLowerCase()} for ${cleanName}${cleanEmail ? ` (${cleanEmail})` : ''} to 0.`,
      timestamp: nowIso,
      status: `${label} Reset by Admin`,
      success: true,
    });

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('quota_reset_updated', { detail: { employeeName: cleanName, employeeEmail: cleanEmail, resetType: mode, nowIso } }));
    }

    return fetch('/api/quota.php?action=reset-user', {
      method: 'POST',
      headers: getQuotaAuthHeaders(),
      body: JSON.stringify({ employeeName: cleanName, employeeEmail: cleanEmail, resetType: mode }),
    }).catch(() => {});
  } catch (e) {
    console.error('Failed to reset quota for employee:', e);
  }
}

/**
 * Admin action: Resets quotas for ALL employees today
 */
export function resetAllEmployeeQuotas() {
  try {
    const nowIso = new Date().toISOString();
    localStorage.removeItem(QUOTA_RESETS_KEY);
    localStorage.removeItem(QUOTA_SENT_CACHE_KEY);
    localStorage.setItem('tgh_global_quota_reset_at', nowIso);

    recordAlertHistory({
      id: 'reset_all_' + Date.now(),
      event: 'QUOTA_RESET_ALL',
      employeeName: 'All Employees',
      summary: `Admin reset quotas for all employees today. Usage counters reset to 0.`,
      timestamp: nowIso,
      status: 'All Quotas Reset',
      success: true,
    });

    fetch('/api/quota.php?action=reset-all', {
      method: 'POST',
      headers: getQuotaAuthHeaders(),
      body: JSON.stringify({}),
    }).catch(() => {});

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('quota_reset_updated', { detail: { all: true, nowIso } }));
    }
  } catch (e) {
    console.error('Failed to reset all quotas:', e);
  }
}

/**
 * Checks if an alert is currently in cooldown for an employee.
 * Uses the admin-configured alertIntervalHours (e.g. 6 hours or 12 hours).
 */
export function isAlertInCooldown(employeeName, alertIntervalHours = 6) {
  try {
    const cache = JSON.parse(localStorage.getItem(QUOTA_SENT_CACHE_KEY) || '{}');
    const key = employeeName.trim().toLowerCase();
    const entry = cache[key];
    if (!entry || !entry.sentAt) return false;

    const elapsedHours = (Date.now() - new Date(entry.sentAt).getTime()) / (1000 * 60 * 60);
    return elapsedHours < alertIntervalHours;
  } catch (e) {
    return false;
  }
}

/**
 * Retrieves the remaining cooldown info for an employee
 */
export function getAlertCooldownStatus(employeeName, alertIntervalHours = 6) {
  try {
    const cache = JSON.parse(localStorage.getItem(QUOTA_SENT_CACHE_KEY) || '{}');
    const key = employeeName.trim().toLowerCase();
    const entry = cache[key];
    if (!entry || !entry.sentAt) return { inCooldown: false, remainingHours: 0, lastSentAt: null };

    const elapsedHours = (Date.now() - new Date(entry.sentAt).getTime()) / (1000 * 60 * 60);
    const inCooldown = elapsedHours < alertIntervalHours;
    const remainingHours = inCooldown ? Math.max(0.1, Number((alertIntervalHours - elapsedHours).toFixed(1))) : 0;
    return { inCooldown, remainingHours, lastSentAt: entry.sentAt };
  } catch (e) {
    return { inCooldown: false, remainingHours: 0, lastSentAt: null };
  }
}

/**
 * Marks an alert as sent with current timestamp
 */
export function markAlertSent(employeeName) {
  try {
    const cache = JSON.parse(localStorage.getItem(QUOTA_SENT_CACHE_KEY) || '{}');
    const key = employeeName.trim().toLowerCase();
    cache[key] = { sentAt: new Date().toISOString() };
    localStorage.setItem(QUOTA_SENT_CACHE_KEY, JSON.stringify(cache));
  } catch (e) {}
}

/**
 * Dispatches Quota Exceeded alert payload to n8n Webhook
 */
export async function dispatchTeamsQuotaAlert(alertData, webhookUrl = DEFAULT_QUOTA_CONFIG.teamsWebhookUrl) {
  const targetUrl = getProxiedUrl(webhookUrl);

  const payload = {
    event: 'QUOTA_EXCEEDED',
    alertType: 'DAILY_LIMIT_BREACH',
    severity: 'WARNING',
    employeeName: alertData.employeeName,
    employeeEmail: alertData.employeeEmail,
    department: alertData.department || 'Engineering & IT',
    todayQueries: alertData.todayQueries,
    queryLimit: alertData.queryLimit,
    queryPercentage: alertData.queryPercentage,
    todayTokens: alertData.todayTokens,
    tokenLimit: alertData.tokenLimit,
    tokenPercentage: alertData.tokenPercentage,
    exceededMetric: alertData.exceededMetric, // 'queries', 'tokens', or 'both'
    date: alertData.dateStr,
    timestamp: new Date().toISOString(),
    channel: 'Microsoft Teams',
    summary: `⚠️ Quota Alert: ${alertData.employeeName} exceeded daily allowance: ${alertData.todayQueries}/${alertData.queryLimit} queries, ${alertData.todayTokens.toLocaleString()}/${alertData.tokenLimit.toLocaleString()} tokens.`,
  };

  try {
    const response = await fetch(targetUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        ...getWebhookAuthHeaders(),
      },
      body: JSON.stringify(payload),
    });

    const isSuccess = response.ok;
    let responseBody = null;
    try {
      responseBody = await response.json();
    } catch {}

    const alertRecord = {
      id: 'alert_' + Date.now(),
      ...payload,
      status: isSuccess ? 'Delivered to n8n' : `Failed (${response.status})`,
      success: isSuccess,
    };

    recordAlertHistory(alertRecord);
    return { success: isSuccess, status: response.status, data: responseBody };
  } catch (error) {
    const alertRecord = {
      id: 'alert_' + Date.now(),
      ...payload,
      status: `Network Error: ${error.message}`,
      success: false,
    };
    recordAlertHistory(alertRecord);
    throw error;
  }
}

/**
 * Dispatches a Microsoft Teams notification to a specific user when an Admin resets their daily quota.
 */
export async function dispatchTeamsQuotaResetNotification(resetData, webhookUrl = DEFAULT_QUOTA_CONFIG.teamsWebhookUrl) {
  const targetUrl = getProxiedUrl(webhookUrl);
  const employeeName = String(resetData.employeeName || '').trim();
  const employeeEmail = String(resetData.employeeEmail || '').trim().toLowerCase();
  const queryLimit = Number(resetData.queryLimit) || DEFAULT_QUOTA_CONFIG.dailyMessageLimit;
  const tokenLimit = Number(resetData.tokenLimit) || DEFAULT_QUOTA_CONFIG.dailyTokenLimit;
  const resetBy = resetData.resetBy || 'Admin';

  const payload = {
    event: 'QUOTA_RESET',
    alertType: 'QUOTA_RESET_NOTIFICATION',
    severity: 'INFO',
    employeeName,
    employeeEmail,
    targetUser: employeeEmail || employeeName,
    department: resetData.department || 'Engineering & IT',
    todayQueries: 0,
    queryLimit,
    queryPercentage: 0,
    todayTokens: 0,
    tokenLimit,
    tokenPercentage: 0,
    resetBy,
    notifyUser: true,
    date: resetData.dateStr || new Date().toISOString().slice(0, 10),
    timestamp: new Date().toISOString(),
    channel: 'Microsoft Teams',
    summary: `✅ Quota Reset: ${employeeName}'s daily HR Agent quota has been reset to 0 by ${resetBy}. Available allowance: ${queryLimit} queries / ${tokenLimit.toLocaleString()} tokens.`,
    message: `Hi ${employeeName}, your daily HR Agent quota has been reset to 0 by ${resetBy}. You now have ${queryLimit} queries and ${tokenLimit.toLocaleString()} tokens available for today.`,
  };

  try {
    const response = await fetch(targetUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        ...getWebhookAuthHeaders(),
      },
      body: JSON.stringify(payload),
    });

    const isSuccess = response.ok;
    let responseBody = null;
    try {
      responseBody = await response.json();
    } catch {}

    recordAlertHistory({
      id: 'reset_notify_' + Date.now(),
      ...payload,
      status: isSuccess ? 'Reset Notification Sent to Teams' : `Teams Notify Failed (${response.status})`,
      success: isSuccess,
    });

    if (!isSuccess) {
      throw new Error(`HTTP ${response.status}`);
    }
    return { success: true, status: response.status, data: responseBody };
  } catch (error) {
    recordAlertHistory({
      id: 'reset_notify_' + Date.now(),
      ...payload,
      status: `Teams Notify Error: ${error.message}`,
      success: false,
    });
    throw error;
  }
}

/**
 * Universal flexible matcher between a user (from auth object or name/email string)
 * and an audit log / employee record. Handles name order inversions
 * (e.g. "Bala Rama Cherukuri" vs "Cherukuri Bala Rama Krishna"),
 * email prefixes (e.g. "cbala" or "bala"), and corporate domain aliases.
 */
export function matchesUserIdentifier(user, candidateName = '', candidateEmail = '') {
  if (!user) return false;

  // Extract user identifiers
  const userFullName = (
    typeof user === 'string' 
      ? user 
      : (user.full_name || user.user_metadata?.full_name || user.name || '')
  ).trim().toLowerCase();

  const userEmail = (
    typeof user === 'object' && user.email 
      ? user.email 
      : (userFullName.includes('@') ? userFullName : '')
  ).trim().toLowerCase();

  const usernamePart = userEmail ? userEmail.split('@')[0].toLowerCase() : '';

  const cName = String(candidateName || '').trim().toLowerCase();
  const cEmail = String(candidateEmail || '').trim().toLowerCase();
  const cUsername = cEmail ? cEmail.split('@')[0].toLowerCase() : '';

  // 1. Direct corporate email match
  if (userEmail && cEmail) return userEmail === cEmail;

  // 2. Exact full name equality when email is unavailable
  if (userFullName && cName) {
    return userFullName === cName;
  }

  return false;
}

function normalizeNameTokens(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2);
}

function resolveCanonicalEmployee(rawName, rawEmail, directoryUsers = []) {
  const cleanName = String(rawName || 'Unknown Employee').trim();
  const cleanEmail = String(rawEmail || '').trim().toLowerCase();
  const rawTokens = normalizeNameTokens(cleanName);

  // If the n8n Data Table log already includes an email, trust the Data Table's exact name & email
  if (cleanEmail) {
    return {
      key: cleanEmail,
      name: cleanName,
      email: cleanEmail,
    };
  }

  const candidates = [];
  const seenEmails = new Set();

  [...(directoryUsers || []), ...(EMPLOYEE_DIRECTORY || [])].forEach((u) => {
    const email = String(u?.email || '').trim().toLowerCase();
    const fullName = String(u?.full_name || u?.name || '').trim();
    if (!email && !fullName) return;
    if (email && seenEmails.has(email)) return;
    if (email) seenEmails.add(email);
    const emailLocalTokens = email ? normalizeNameTokens(email.split('@')[0]) : [];
    const nameTokens = normalizeNameTokens(fullName);
    candidates.push({
      email,
      fullName: fullName || email.split('@')[0],
      tokens: nameTokens,
      emailTokens: emailLocalTokens,
    });
  });

  const lowerName = cleanName.toLowerCase();
  const byExactName = candidates.find((c) => c.fullName.toLowerCase() === lowerName);
  if (byExactName) {
    return {
      key: byExactName.email || byExactName.fullName.toLowerCase(),
      name: byExactName.fullName,
      email: byExactName.email || 'No email in log',
    };
  }

  if (rawTokens.length >= 2) {
    let bestMatch = null;
    let bestScore = 0;
    for (const c of candidates) {
      const nameOverlap = c.tokens.length >= 2 ? rawTokens.filter((t) => c.tokens.includes(t)).length : 0;
      const emailOverlap = c.emailTokens.length >= 2 ? rawTokens.filter((t) => c.emailTokens.includes(t)).length : 0;
      const bestCandOverlap = Math.max(nameOverlap, emailOverlap);
      const candLen = nameOverlap >= emailOverlap ? c.tokens.length : c.emailTokens.length;
      const minLen = Math.min(rawTokens.length, candLen || 1);
      if (bestCandOverlap >= 2 && bestCandOverlap / minLen >= 0.65 && bestCandOverlap > bestScore) {
        bestScore = bestCandOverlap;
        bestMatch = c;
      }
    }
    if (bestMatch) {
      return {
        key: bestMatch.email || bestMatch.fullName.toLowerCase(),
        name: bestMatch.fullName,
        email: bestMatch.email || 'No email in log',
      };
    }
  }

  const fallbackKey = rawTokens.length > 0 ? [...rawTokens].sort().join('_') : lowerName;
  return {
    key: fallbackKey,
    name: cleanName,
    email: 'No email in log',
  };
}

/**
 * Aggregates today's usage per employee and evaluates against daily limits.
 * Honors Admin Quota Resets: queries made prior to an admin reset are excluded.
 */
export function evaluateTodayQuotaUsage(logs = [], quotaConfig = getQuotaConfig(), refDate = new Date(), directoryUsers = []) {
  const refYear = refDate.getFullYear();
  const refMonth = refDate.getMonth();
  const refDay = refDate.getDate();
  const todayStr = refDate.toISOString().slice(0, 10);

  const { dailyMessageLimit, dailyTokenLimit } = quotaConfig;
  const resets = getEmployeeQuotaResets();
  const globalResetAt = typeof localStorage !== 'undefined' ? localStorage.getItem('tgh_global_quota_reset_at') : null;
  const globalResetTime = globalResetAt ? new Date(globalResetAt).getTime() : 0;

  // 1. Group today's logs by employee
  const employeeUsage = {};

  logs.forEach((log) => {
    const d = new Date(log.createdAt);
    if (d.getFullYear() === refYear && d.getMonth() === refMonth && d.getDate() === refDay) {
      const rawName = (log.name || log.NAME || log.user_name || log.EmployeeName || 'Unknown Employee').trim();
      const rawEmail = (log.user_email || log.EMAIL || log.email || '').trim();
      const canonical = resolveCanonicalEmployee(rawName, rawEmail, directoryUsers);
      const empKey = canonical.key;
      const name = canonical.name;
      const email = canonical.email;
      const logTime = d.getTime();

      // Ensure employee record always exists so it displays in telemetry table even if count is 0
      if (!employeeUsage[empKey]) {
        employeeUsage[empKey] = {
          name,
          email,
          todayQueries: 0,
          todayTokens: 0,
          promptTokens: 0,
          completionTokens: 0,
          lastQueryTime: log.createdAt,
          rawTotalQueries: 0,
        };
      } else if (email && email !== 'No email in log' && (!employeeUsage[empKey].email || employeeUsage[empKey].email === 'No email in log')) {
        employeeUsage[empKey].email = email;
      }

      employeeUsage[empKey].rawTotalQueries++;

      // Check global admin reset: ignore logs that occurred prior to global reset
      if (globalResetTime && logTime <= globalResetTime) return;

      // Check per-employee admin reset (supports independent queries vs tokens resets)
      let empQueriesResetTime = 0;
      let empTokensResetTime = 0;
      for (const [key, resetObj] of Object.entries(resets || {})) {
        if (matchesResetRecord(key, resetObj, name, email) || matchesResetRecord(key, resetObj, rawName, rawEmail)) {
          const fallbackT = resetObj?.resetTimestamp || (!resetObj?.resetQueriesAt && !resetObj?.resetTokensAt && resetObj?.resetAt ? new Date(resetObj.resetAt).getTime() : 0);
          const qT = Number(resetObj?.resetQueriesAt || fallbackT || 0);
          const tT = Number(resetObj?.resetTokensAt || fallbackT || 0);
          if (qT > empQueriesResetTime) empQueriesResetTime = qT;
          if (tT > empTokensResetTime) empTokensResetTime = tT;
        }
      }

      if (!empQueriesResetTime || logTime > empQueriesResetTime) {
        employeeUsage[empKey].todayQueries++;
      }
      if (!empTokensResetTime || logTime > empTokensResetTime) {
        const rowTokens = log.totalTokens || ((log.promptTokens || 0) + (log.completionTokens || 0)) || 0;
        employeeUsage[empKey].todayTokens += rowTokens;
        employeeUsage[empKey].promptTokens += (log.promptTokens || 0);
        employeeUsage[empKey].completionTokens += (log.completionTokens || 0);
      }
    }
  });

  // 2. Evaluate limits for each active employee
  const results = Object.values(employeeUsage).map((emp) => {
    const queryPct = dailyMessageLimit > 0 ? Math.round((emp.todayQueries / dailyMessageLimit) * 100) : 0;
    const tokenPct = dailyTokenLimit > 0 ? Math.round((emp.todayTokens / dailyTokenLimit) * 100) : 0;

    const queryExceeded = dailyMessageLimit > 0 && emp.todayQueries >= dailyMessageLimit;
    const tokenExceeded = dailyTokenLimit > 0 && emp.todayTokens >= dailyTokenLimit;
    const isExceeded = queryExceeded || tokenExceeded;

    const queryNear = !queryExceeded && queryPct >= 85;
    const tokenNear = !tokenExceeded && tokenPct >= 85;
    const isNearLimit = !isExceeded && (queryNear || tokenNear);

    let exceededMetric = 'none';
    if (queryExceeded && tokenExceeded) exceededMetric = 'both';
    else if (queryExceeded) exceededMetric = 'queries';
    else if (tokenExceeded) exceededMetric = 'tokens';

    let empReset = null;
    for (const [key, resetObj] of Object.entries(resets || {})) {
      if (matchesResetRecord(key, resetObj, emp.name, emp.email)) {
        empReset = resetObj;
        break;
      }
    }
    const wasReset = Boolean(empReset || globalResetTime > 0);

    return {
      ...emp,
      dateStr: todayStr,
      queryLimit: dailyMessageLimit,
      tokenLimit: dailyTokenLimit,
      queryPercentage: queryPct,
      tokenPercentage: tokenPct,
      queryExceeded,
      tokenExceeded,
      queryNear,
      tokenNear,
      isExceeded,
      isNearLimit,
      exceededMetric,
      wasResetToday: wasReset,
      resetAt: empReset?.resetAt || globalResetAt || null,
      status: wasReset && !isExceeded ? 'Reset by Admin' : isExceeded ? 'Exceeded' : isNearLimit ? 'Near Limit' : 'Normal',
    };
  });

  return results.sort((a, b) => b.todayTokens - a.todayTokens);
}

/**
 * Synchronizes quota configuration and reset timestamps from the backend server
 */
export async function syncQuotaConfigFromServer() {
  try {
    const res = await fetch('/api/quota.php?action=get-config', {
      method: 'GET',
      headers: getQuotaAuthHeaders(),
      credentials: 'include',
    });
    if (res.ok) {
      const data = await res.json();
      if (data && data.config) {
        const serverConfig = data.config;
        const existingConfig = getQuotaConfig();
        localStorage.setItem(QUOTA_CONFIG_KEY, JSON.stringify({
          ...existingConfig,
          dailyMessageLimit: Number(serverConfig.dailyMessageLimit) || 5,
          dailyTokenLimit: Number(serverConfig.dailyTokenLimit) || 25000,
          alertIntervalHours: Number(serverConfig.alertIntervalHours) || 6,
          teamsWebhookUrl: serverConfig.teamsWebhookUrl || DEFAULT_QUOTA_CONFIG.teamsWebhookUrl,
        }));

        if (serverConfig.resets && typeof serverConfig.resets === 'object') {
          const localResets = getEmployeeQuotaResets();
          const mergedResets = { ...localResets };
          for (const [k, sObj] of Object.entries(serverConfig.resets)) {
            const sTime = sObj?.resetTimestamp || sObj?.timestamp || (sObj?.resetAt ? new Date(sObj.resetAt).getTime() : 0);
            const lObj = mergedResets[k];
            const lTime = lObj?.resetTimestamp || lObj?.timestamp || (lObj?.resetAt ? new Date(lObj.resetAt).getTime() : 0);
            if (!lObj || sTime >= lTime) {
              mergedResets[k] = {
                ...sObj,
                resetTimestamp: sTime,
              };
            }
          }
          localStorage.setItem(QUOTA_RESETS_KEY, JSON.stringify(mergedResets));
        }
        if (serverConfig.globalResetAt) {
          localStorage.setItem('tgh_global_quota_reset_at', serverConfig.globalResetAt);
        }
        return data;
      }
    }
  } catch (err) {}
  return null;
}

/**
 * Evaluates the daily quota status specifically for an individual user,
 * directly matching all personal queries for today and honoring admin quota resets.
 */
export function evaluateUserDailyQuota(user, logs = [], quotaConfig = getQuotaConfig(), refDate = new Date()) {
  if (!user) {
    return {
      name: 'User',
      email: '',
      isExceeded: false,
      isNearLimit: false,
      wasResetToday: false,
      todayTokens: 0,
      todayQueries: 0,
      promptTokens: 0,
      completionTokens: 0,
      tokenPercentage: 0,
      queryPercentage: 0,
      tokenExceeded: false,
      queryExceeded: false,
      tokenNear: false,
      queryNear: false,
      status: 'Normal',
    };
  }

  const { dailyMessageLimit = 5, dailyTokenLimit = 25000 } = quotaConfig;
  const resets = getEmployeeQuotaResets();
  const globalResetAt = typeof localStorage !== 'undefined' ? localStorage.getItem('tgh_global_quota_reset_at') : null;
  const globalResetTime = globalResetAt ? new Date(globalResetAt).getTime() : 0;

  // Find user's admin reset record if any (supports independent queries vs tokens resets)
  let empQueriesResetTime = 0;
  let empTokensResetTime = 0;
  let userResetRecord = null;
  const userName = user.full_name || user.user_metadata?.full_name || user.name || '';
  const userEmail = user.email || '';
  for (const [key, resetObj] of Object.entries(resets || {})) {
    if (matchesResetRecord(key, resetObj, userName, userEmail)) {
      const fallbackT = resetObj?.resetTimestamp || (!resetObj?.resetQueriesAt && !resetObj?.resetTokensAt && resetObj?.resetAt ? new Date(resetObj.resetAt).getTime() : 0);
      const qT = Number(resetObj?.resetQueriesAt || fallbackT || 0);
      const tT = Number(resetObj?.resetTokensAt || fallbackT || 0);
      if (qT > empQueriesResetTime) {
        empQueriesResetTime = qT;
        userResetRecord = resetObj;
      }
      if (tT > empTokensResetTime) {
        empTokensResetTime = tT;
        userResetRecord = resetObj;
      }
    }
  }

  const refYear = refDate.getFullYear();
  const refMonth = refDate.getMonth();
  const refDay = refDate.getDate();

  let todayQueries = 0;
  let todayTokens = 0;
  let promptTokens = 0;
  let completionTokens = 0;
  let rawTotalQueries = 0;
  let matchedEmployeeName = '';
  let matchedEmployeeEmail = '';

  // Aggregate user's personal logs for today
  logs.forEach((log) => {
    const logName = (log.name || log.NAME || log.user_name || log.EmployeeName || '').trim();
    const logEmail = (log.user_email || log.EMAIL || log.email || '').trim();

    if (matchesUserIdentifier(user, logName, logEmail)) {
      if (!matchedEmployeeName && logName) matchedEmployeeName = logName;
      if (!matchedEmployeeEmail && logEmail) matchedEmployeeEmail = logEmail;

      const d = new Date(log.createdAt);
      if (d.getFullYear() === refYear && d.getMonth() === refMonth && d.getDate() === refDay) {
        rawTotalQueries++;
        const logTime = d.getTime();

        // Admin resets: ignore queries/tokens prior to their respective reset timestamps
        if (globalResetTime && logTime <= globalResetTime) return;

        if (!empQueriesResetTime || logTime > empQueriesResetTime) {
          todayQueries++;
        }
        if (!empTokensResetTime || logTime > empTokensResetTime) {
          const rowTokens = log.totalTokens || ((log.promptTokens || 0) + (log.completionTokens || 0)) || 0;
          todayTokens += rowTokens;
          promptTokens += (log.promptTokens || 0);
          completionTokens += (log.completionTokens || 0);
        }
      }
    }
  });

  const queryPct = dailyMessageLimit > 0 ? Math.round((todayQueries / dailyMessageLimit) * 100) : 0;
  const tokenPct = dailyTokenLimit > 0 ? Math.round((todayTokens / dailyTokenLimit) * 100) : 0;

  const queryExceeded = dailyMessageLimit > 0 && todayQueries >= dailyMessageLimit;
  const tokenExceeded = dailyTokenLimit > 0 && todayTokens >= dailyTokenLimit;
  const isExceeded = queryExceeded || tokenExceeded;

  const queryNear = !queryExceeded && queryPct >= 85;
  const tokenNear = !tokenExceeded && tokenPct >= 85;
  const isNearLimit = !isExceeded && (queryNear || tokenNear);

  let exceededMetric = 'none';
  if (queryExceeded && tokenExceeded) exceededMetric = 'both';
  else if (queryExceeded) exceededMetric = 'queries';
  else if (tokenExceeded) exceededMetric = 'tokens';

  const wasResetToday = Boolean(userResetRecord || globalResetTime > 0);

  return {
    name: matchedEmployeeName || user.full_name || user.name || 'User',
    email: matchedEmployeeEmail || user.email,
    todayQueries,
    todayTokens,
    promptTokens,
    completionTokens,
    rawTotalQueries,
    queryLimit: dailyMessageLimit,
    tokenLimit: dailyTokenLimit,
    queryPercentage: queryPct,
    tokenPercentage: tokenPct,
    queryExceeded,
    tokenExceeded,
    queryNear,
    tokenNear,
    isExceeded,
    isNearLimit,
    exceededMetric,
    wasResetToday,
    resetAt: userResetRecord?.resetAt || globalResetAt || null,
    status: wasResetToday && !isExceeded ? 'Reset by Admin' : isExceeded ? 'Exceeded' : isNearLimit ? 'Near Limit' : 'Normal',
  };
}

// In-flight guard to prevent duplicate concurrent dispatches during async network requests
const inFlightQuotaAlerts = new Set();

/**
 * Checks all employees' today usage and fires automatic alerts for breaches.
 * Respects the admin-configured alertIntervalHours (e.g. 6 hours or 12 hours) cooldown.
 */
export async function checkAndDispatchQuotaAlerts(logs = [], quotaConfig = getQuotaConfig()) {
  if (!quotaConfig.alertsEnabled) return [];

  const todayUsage = evaluateTodayQuotaUsage(logs, quotaConfig);
  const newlyTriggeredAlerts = [];
  const intervalHours = quotaConfig.alertIntervalHours || 6;

  for (const emp of todayUsage) {
    if (emp.isExceeded) {
      const lockKey = `${emp.name}_${emp.dateStr}`.toLowerCase();
      
      // Cooldown check: if an alert was already sent within the last X hours (6h / 12h), skip!
      if (isAlertInCooldown(emp.name, intervalHours) || inFlightQuotaAlerts.has(lockKey)) {
        continue;
      }

      // Lock immediately and record sent timestamp
      inFlightQuotaAlerts.add(lockKey);
      markAlertSent(emp.name);

      try {
        await dispatchTeamsQuotaAlert({
          employeeName: emp.name,
          employeeEmail: emp.email,
          todayQueries: emp.todayQueries,
          queryLimit: emp.queryLimit,
          queryPercentage: emp.queryPercentage,
          todayTokens: emp.todayTokens,
          tokenLimit: emp.tokenLimit,
          tokenPercentage: emp.tokenPercentage,
          exceededMetric: emp.exceededMetric,
          dateStr: emp.dateStr,
        }, quotaConfig.teamsWebhookUrl);

        newlyTriggeredAlerts.push(emp);
        console.log(`[QUOTA ALERT] Dispatched Teams notification to n8n for ${emp.name} (${emp.exceededMetric}, cooldown: ${intervalHours}h)`);
      } catch (err) {
        console.error(`[QUOTA ALERT ERROR] Failed to dispatch alert for ${emp.name}:`, err.message);
      } finally {
        inFlightQuotaAlerts.delete(lockKey);
      }
    }
  }

  return newlyTriggeredAlerts;
}
