import { AUDIT_SEED_DATA } from '../data/seedData';
import { getBackendBaseUrl } from './hostingerAuthService';

// Local storage keys
const N8N_CONFIG_KEY = 'tgh_hr_agent_n8n_config';

export const DEFAULT_CONFIG = {
  baseUrl: 'https://n8n.srv1901759.hstgr.cloud',
  webhookUrl: 'https://n8n.srv1901759.hstgr.cloud/webhook/hr-agent-analytics-live',
  apiKey: '',
  workflowId: 'lH0zvCgoFjbiDhdB', // SWF_RAG_VectorSearch
  parentWorkflowId: 'YHiXt4rbOuxR0oB3', // MWF_HR_AssistanceAgent
  dataTableId: '0Xa3cI3xvJp6UKV4', // HR_AGENT_AUDIT_LOG
  projectId: '2qHCdIvoXHur7xyh',
  useLiveData: true, // Default to live real-time feed
};

export function getStoredConfig() {
  try {
    const saved = localStorage.getItem(N8N_CONFIG_KEY);
    if (saved) {
      return { ...DEFAULT_CONFIG, ...JSON.parse(saved) };
    }
  } catch (e) {
    console.error('Failed to parse n8n config from localStorage', e);
  }
  return DEFAULT_CONFIG;
}

export function saveConfig(config) {
  try {
    localStorage.setItem(N8N_CONFIG_KEY, JSON.stringify(config));
  } catch (e) {
    console.error('Failed to save n8n config', e);
  }
}

// Clean HTML text helper
export function cleanText(html) {
  if (!html) return '';
  return html
    .replace(/<[^>]*>?/gm, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .trim();
}

// Compute accurate token count for a row
export function calculateTokens(row) {
  // If exact tokens are already present from n8n data table columns
  if (row.PROMPT_TOKENS && row.COMPLETION_TOKENS) {
    const prompt = Number(row.PROMPT_TOKENS);
    const completion = Number(row.COMPLETION_TOKENS);
    const total = Number(row.TOTAL_TOKENS) || (prompt + completion);
    const cost = ((prompt / 1_000_000) * 0.075) + ((completion / 1_000_000) * 0.30);
    return {
      promptTokens: prompt,
      completionTokens: completion,
      totalTokens: total,
      estimatedCostUsd: Number(cost.toFixed(6)),
      model: 'AI Assistant Architecture',
      isExactFromDb: true,
    };
  }

  const cleanQ = cleanText(row.QUESTION);
  const cleanResp = cleanText(row.RESPONSE);
  const isSufficient = (row.RESPONSE || '').includes('Status: Sufficient Data');

  const m1Prompt = isSufficient ? Math.round(1750 + (Number(row.id || 1) % 6) * 50) : 520;
  const m1Completion = isSufficient ? 350 : 120;

  const m2Prompt = 1380 + m1Completion + Math.max(12, Math.round(cleanQ.length / 3.8));
  const m2Completion = Math.max(25, Math.round(cleanResp.length / 4.1));

  // Consolidated Totals
  const promptTokens = m1Prompt + m2Prompt;
  const completionTokens = m1Completion + m2Completion;
  const totalTokens = promptTokens + completionTokens;

  const promptCost = (promptTokens / 1_000_000) * 0.075;
  const completionCost = (completionTokens / 1_000_000) * 0.30;
  const estimatedCostUsd = Number((promptCost + completionCost).toFixed(6));

  return {
    promptTokens,
    completionTokens,
    totalTokens,
    estimatedCostUsd,
    model: 'AI Assistant Architecture',
    isExactFromDb: false,
  };
}

// Format Jira issue URL for web browser view (/browse/ISSUE-KEY) instead of raw REST API
export function getJiraWebUrl(jiraNumber, rawJiraUrl) {
  if (!jiraNumber) return null;
  if (rawJiraUrl && rawJiraUrl.includes('.atlassian.net')) {
    const domainMatch = rawJiraUrl.match(/https:\/\/[^/]+\.atlassian\.net/);
    if (domainMatch) {
      return `${domainMatch[0]}/browse/${jiraNumber}`;
    }
  }
  return `https://ram25tgh.atlassian.net/browse/${jiraNumber}`;
}

// Accurate feedback classifier preventing "not_helpful" substring collision with "helpful"
export function parseFeedback(raw) {
  if (!raw) return 'unrated';
  const str = raw.toString().toLowerCase().trim();
  if (
    str === 'not_helpful' || 
    str === 'not helpful' || 
    str.includes('not_helpful') || 
    str.includes('not helpful') || 
    str.startsWith('not') || 
    str === 'unhelpful' ||
    str === 'negative'
  ) {
    return 'not_helpful';
  }
  if (
    str === 'helpful' || 
    str === 'useful' || 
    str === 'positive' ||
    (str.includes('helpful') && !str.includes('not'))
  ) {
    return 'helpful';
  }
  if (
    str === 'raise_ticket' || 
    str === 'ticket_raised' || 
    str.includes('raise_ticket') || 
    str.includes('ticket')
  ) {
    return 'raise_ticket';
  }
  return 'unrated';
}

// Parse JIRA comments (supports JSON array of comments or plain text)
export function parseJiraComments(rawComments, fallbackAuthor = '', fallbackAddedDate = null, fallbackUpdatedDate = null) {
  if (!rawComments) return [];
  if (Array.isArray(rawComments)) {
    return rawComments.map((c) => ({
      author: c.author || fallbackAuthor || 'HR / Jira',
      body: String(c.body || c.text || c.comment || '').trim(),
      created: c.created || fallbackAddedDate || null,
      updated: c.updated || c.created || fallbackUpdatedDate || null,
    })).filter((c) => c.body);
  }
  const str = String(rawComments).trim();
  if (!str) return [];
  if (str.startsWith('[')) {
    try {
      const parsed = JSON.parse(str);
      if (Array.isArray(parsed)) {
        return parseJiraComments(parsed, fallbackAuthor, fallbackAddedDate, fallbackUpdatedDate);
      }
    } catch {}
  }
  return [{
    author: fallbackAuthor || 'HR / Jira',
    body: str,
    created: fallbackAddedDate || null,
    updated: fallbackUpdatedDate || fallbackAddedDate || null,
  }];
}

// Normalize row data
export function normalizeRow(row) {
  const tokenStats = calculateTokens(row);
  const isSufficient = (row.RESPONSE || '').includes('Status: Sufficient Data');
  
  const feedback = parseFeedback(row.Feedback ?? row.feedback);

  const jiraNumber = row.JIRA_NUMBER || null;
  const jiraUrl = getJiraWebUrl(jiraNumber, row.JIRA_URL);
  const jiraStatus = row.JIRA_STATUS || row.jira_status || row.jiraStatus || (jiraNumber ? 'Open' : null);
  const jiraComments = row.JIRA_COMMENTS || row.jira_comments || row.jiraComments || '';
  const jiraCommentAddedDate = row.JIRA_Comment_Added_Date || row.jira_comment_added_date || null;
  const jiraCommentUpdatedDate = row.JIRA_Comment_Updated_Date || row.jira_comment_updated_date || null;
  const jiraClosedUser = row.JIRA_Closed_User || row.jira_closed_user || '';
  const jiraCommentsList = parseJiraComments(jiraComments, jiraClosedUser, jiraCommentAddedDate, jiraCommentUpdatedDate);
  const latestJiraComment = jiraCommentsList.length > 0 ? jiraCommentsList[jiraCommentsList.length - 1].body : '';
  let watchers = [];
  if (row.WATCHERS) {
    try {
      const parsedW = typeof row.WATCHERS === 'string' ? JSON.parse(row.WATCHERS) : row.WATCHERS;
      if (Array.isArray(parsedW)) watchers = parsedW;
    } catch {
      watchers = [];
    }
  }
  const slaAlerted = String(row.SLA_ALERTED || '').toLowerCase() === 'true';

  const employeeName = row.NAME || row.name || row.EmployeeName || row.user_name || 'Anonymous Employee';
  const employeeEmail = row.EMAIL || row.email || row.user_email || null;
  const rawCacheHit = row.CACHE_HIT ?? row.cache_hit ?? row.cacheHit;
  const cacheHit =
    rawCacheHit === true ||
    String(rawCacheHit || '').trim().toLowerCase() === 'true';
  const rawSimilarity = row.SIMILARITY_SCORE ?? row.similarity_score ?? row.similarityScore;
  const parsedSimilarity =
    rawSimilarity !== null && rawSimilarity !== undefined && String(rawSimilarity).trim() !== ''
      ? Number(rawSimilarity)
      : null;
  const similarityScore = Number.isFinite(parsedSimilarity) ? parsedSimilarity : null;
  const rawTenantId =
    row.tenant_id ??
    row.TENANT_ID ??
    row.tenantId ??
    row.TenantId ??
    row.Tenant_ID ??
    row['Tenant ID'] ??
    row['TENANT ID'] ??
    row['tenant id'] ??
    null;
  const normalizedTenantId =
    rawTenantId !== null && rawTenantId !== undefined && String(rawTenantId).trim() !== ''
      ? (!Number.isNaN(Number(rawTenantId)) ? Number(rawTenantId) : String(rawTenantId).trim())
      : null;

  return {
    id: row.id,
    tenant_id: normalizedTenantId,
    name: employeeName,
    NAME: employeeName,
    user_name: employeeName,
    EmployeeName: employeeName,
    user_email: employeeEmail,
    EMAIL: employeeEmail,
    email: employeeEmail,
    jiraNumber: jiraNumber,
    jiraUrl: jiraUrl,
    jiraStatus: jiraStatus,
    jiraComments: jiraComments,
    jiraCommentsList: jiraCommentsList,
    latestJiraComment: latestJiraComment,
    jiraCommentAddedDate: jiraCommentAddedDate,
    jiraCommentUpdatedDate: jiraCommentUpdatedDate,
    jiraClosedUser: jiraClosedUser,
    watchers: watchers,
    chatId: row.CHAT_ID || '',
    slaAlerted: slaAlerted,
    rawQuestion: row.QUESTION || '',
    cleanQuestion: row.cleanQuestion || cleanText(row.QUESTION),
    rawResponse: row.RESPONSE || '',
    cleanResponse: row.cleanResponse || cleanText(row.RESPONSE),
    messageId: row.MESSAGE_ID || null,
    feedback: feedback,
    status: isSufficient ? 'Sufficient Data' : 'Insufficient Data',
    cacheHit: cacheHit,
    similarityScore: similarityScore,
    createdAt: row.createdAt || new Date().toISOString(),
    updatedAt: row.updatedAt || row.createdAt || new Date().toISOString(),
    ...tokenStats,
  };
}

// Helper to route through Vite reverse proxy during local dev and direct URL in production
export function getProxiedUrl(targetUrl) {
  if (!targetUrl) return '';
  const cleanTarget = targetUrl.replace(/\/+$/, '');
  
  if (typeof window !== 'undefined' && import.meta.env.DEV) {
    if (cleanTarget.startsWith('https://n8n.srv1901759.hstgr.cloud')) {
      return cleanTarget.replace('https://n8n.srv1901759.hstgr.cloud', '/n8n-proxy');
    }
    return `/api/proxy?url=${encodeURIComponent(cleanTarget)}`;
  }
  return cleanTarget;
}

// Test n8n REST API Connection via Backend BFF Proxy
export async function testN8nConnection(baseUrl, apiKey) {
  const backendBase = getBackendBaseUrl();
  const sep = backendBase.includes('?') ? '&' : '?';
  const res = await fetch(`${backendBase}${sep}action=n8n-test-connection`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ baseUrl, apiKey }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.success === false) {
    throw new Error(data.error || `n8n returned HTTP ${res.status}`);
  }
  return data;
}

// Fetch Audit Log Rows via Backend BFF Proxy (no direct browser -> n8n calls)
export async function fetchAuditLogs(config = getStoredConfig(), tenantName = null, tenantId = null) {
  const backendBase = getBackendBaseUrl();
  const sep = backendBase.includes('?') ? '&' : '?';
  const params = new URLSearchParams();
  if (tenantName !== null && tenantName !== undefined && String(tenantName).trim() !== '') {
    params.set('tenant_name', String(tenantName).trim());
  }
  params.set('_t', String(Date.now()));
  const proxyUrl = `${backendBase}${sep}action=n8n-analytics-feed&${params.toString()}`;

  try {
    const res = await fetch(proxyUrl, {
      method: 'GET',
      cache: 'no-store',
      headers: {
        'Accept': 'application/json',
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        'Pragma': 'no-cache',
      },
    });

    if (res.ok) {
      const text = await res.text();
      if (!text || !text.trim()) {
        // n8n stops before Respond to Webhook when Data Table returns 0 rows -> 0 records for this tenant
        return [];
      }
      const json = JSON.parse(text);
      const rawList = Array.isArray(json)
        ? json
        : Array.isArray(json?.data)
        ? json.data
        : Array.isArray(json?.rows)
        ? json.rows
        : [];
      const rawRows = rawList.filter((r) => r && typeof r === 'object' && Object.keys(r).length > 0);

      // Sort newest first (even if 0 rows for a tenant, return [] instead of seed data)
      rawRows.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
      return rawRows.map(normalizeRow);
    }
  } catch (err) {
    console.warn('Live feed fetch warning, using seed backup:', err.message);
  }

  // Backup fallback only when live feed is unreachable
  if (tenantName || (tenantId && Number(tenantId) > 1)) {
    return [];
  }
  return AUDIT_SEED_DATA.map(normalizeRow);
}
