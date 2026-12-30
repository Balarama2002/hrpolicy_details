/**
 * n8nConnectorProvisioner.js
 *
 * Swappable Provisioner Adapter (Approach A -> Approach B ready).
 * Currently implements Approach A:
 *   1. Auto-creates a dedicated `<CompanyName>_HR_Agent` folder in n8n.
 *   2. Creates `<CompanyName>_<Provider>` credentials in n8n Credential Manager.
 *   3. Clones the 4 tenant-specific workflows from `Template_HR Agent` into that folder
 *      with isolated `pineconeNamespace` and tenant-scoped credential bindings.
 *
 * To switch to Approach B (single shared master workflow) in the future,
 * only this adapter file needs to be swapped; MySQL & UI remain unchanged.
 */

import crypto from 'crypto';

const N8N_BASE_URL = (process.env.N8N_BASE_URL || 'https://n8n.srv1901759.hstgr.cloud').replace(/\/+$/, '');
const N8N_API_KEY = process.env.N8N_API_KEY || '';
const N8N_PROJECT_ID = process.env.N8N_PROJECT_ID || '2qHCdIvoXHur7xyh';

// Template workflow IDs inside `Template_HR Agent` folder (t5YRYepICRJ152oQ)
const TEMPLATE_WORKFLOWS = {
  vectorSearch: process.env.N8N_TEMPLATE_VECTOR_SEARCH_ID || 'mZ7IeOVq3ps4yCAd',
  ingestion: process.env.N8N_TEMPLATE_INGESTION_ID || 'kkDUDVlefvjGvdjK',
  teamsAgent: process.env.N8N_TEMPLATE_TEAMS_AGENT_ID || 'uwybM5CRvHCYz06D',
  slackAgent: process.env.N8N_TEMPLATE_SLACK_AGENT_ID || 'Sbcr8Z0BE8WdyUrk',
  alerts: process.env.N8N_TEMPLATE_ALERTS_ID || 'QOjuuznqzB6E41zU',
  notifyCustomer: process.env.N8N_TEMPLATE_NOTIFY_CUSTOMER_ID || 'f4RjMP8VKNbaKZAX',
  returnNotifyCustomer: process.env.N8N_TEMPLATE_RETURN_NOTIFY_ID || 'XI2Exdt4NZMzer12',
  jiraStatusSync: process.env.N8N_TEMPLATE_JIRA_SYNC_ID || 'YIDD8zLy5vmXDBZK',
  duplicateTicketCheck: process.env.N8N_TEMPLATE_DUPLICATE_TICKET_ID || 'Dclz992GKaYRs00l',
};

const CREDENTIAL_TYPE_MAP = {
  google_drive: { service_account: 'googleApi', oauth2: 'googleDriveOAuth2Api' },
  aws_s3: { access_key: 'aws' },
  sharepoint: { app_only: 'microsoftSharePointOAuth2Api', oauth2: 'microsoftSharePointOAuth2Api' },
  teams: { webhook: 'httpHeaderAuth', oauth2: 'microsoftTeamsOAuth2Api' },
  slack: { bot_token: 'slackApi', webhook: 'httpHeaderAuth' },
  gchat: { webhook: 'httpHeaderAuth', oauth2: 'googleChatOAuth2Api' },
  pinecone: { api_key: 'pineconeApi' },
  chroma: { api_key: 'httpHeaderAuth' },
  supabase: { api_key: 'supabaseApi' },
  gemini: { api_key: 'googlePalmApi' },
  openai: { api_key: 'openAiApi' },
  claude: { api_key: 'anthropicApi' },
  mistral: { api_key: 'mistralCloudApi' },
  openrouter: { api_key: 'openRouterApi' },
  gemini_embed: { api_key: 'googlePalmApi' },
  openai_embed: { api_key: 'openAiApi' },
  mistral_embed: { api_key: 'mistralCloudApi' },
  cohere_embed: { api_key: 'cohereApi' },
  jira: { api_token: 'jiraSoftwareCloudApi' },
  servicenow: { basic_auth: 'httpBasicAuth' },
  freshservice: { api_key: 'httpHeaderAuth' },
  greythr: { api_key: 'httpHeaderAuth' },
  zoho_people: { oauth2: 'httpHeaderAuth' },
};

function getN8nBaseUrl() {
  return (process.env.N8N_BASE_URL || 'https://n8n.srv1901759.hstgr.cloud').replace(/\/+$/, '');
}

function getN8nApiKey() {
  return (process.env.N8N_API_KEY || '').trim();
}

function getN8nProjectId() {
  return process.env.N8N_PROJECT_ID || '2qHCdIvoXHur7xyh';
}

function isN8nApiConfigured() {
  return getN8nApiKey().length > 10;
}

async function n8nRequest(endpoint, options = {}) {
  if (!isN8nApiConfigured()) {
    return { skipped: true, reason: 'N8N_API_KEY not configured in server .env' };
  }
  const url = `${getN8nBaseUrl()}/api/v1${endpoint}`;
  const response = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      'X-N8N-API-KEY': getN8nApiKey(),
      ...(options.headers || {}),
    },
  });
  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text };
  }
  if (!response.ok) {
    throw new Error(data?.message || data?.error || `n8n API error (${response.status})`);
  }
  return data;
}

export function buildTenantResourceName(companyName, suffix) {
  const cleanCompany = (companyName || 'Tenant')
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return `${cleanCompany}_${suffix}`;
}

export function resolveN8nCredentialType(provider, authMode) {
  const map = CREDENTIAL_TYPE_MAP[provider] || {};
  return map[authMode] || Object.values(map)[0] || 'httpHeaderAuth';
}

/**
 * Maps UI form fields to n8n's exact credential data schema per provider.
 */
export function mapCredentialDataForN8n(provider, authMode, raw = {}) {
  const secret = (raw.secret || raw.apiKey || raw.accessToken || raw.privateKey || raw.clientSecret || '').trim();
  switch (provider) {
    case 'pinecone':
      return { apiKey: secret, ...(raw.environment ? { environment: raw.environment } : {}) };
    case 'supabase':
      return {
        host: (raw.endpoint || raw.host || '').trim(),
        serviceRole: secret,
      };
    case 'gemini':
    case 'gemini_embed':
      return { apiKey: secret };
    case 'openai':
    case 'openai_embed':
      return { apiKey: secret };
    case 'claude':
      return { apiKey: secret };
    case 'mistral':
    case 'mistral_embed':
      return { apiKey: secret };
    case 'openrouter':
      return { apiKey: secret };
    case 'cohere_embed':
      return { apiKey: secret };
    case 'aws_s3':
      return {
        region: raw.region || 'ap-south-1',
        accessKeyId: raw.accessKeyId || '',
        secretAccessKey: secret,
      };
    case 'google_drive':
      if (authMode === 'service_account') {
        return { email: raw.email || '', privateKey: raw.privateKey || secret };
      }
      return {
        clientId: raw.clientId || '',
        clientSecret: raw.clientSecret || secret,
        ...(raw.oauthTokenData
          ? { oauthTokenData: raw.oauthTokenData }
          : raw.refreshToken
          ? { oauthTokenData: { refresh_token: raw.refreshToken, token_type: 'Bearer' } }
          : {}),
      };
    case 'sharepoint': {
      const cleanSubdomain = String(raw.subdomain || '')
        .trim()
        .replace(/^https?:\/\//i, '')
        .split('.')[0]
        .trim();
      const cleanAzureTenant = String(raw.azureTenantId || raw.tenantId || '').trim();
      const rawScope = String(raw.scopes || raw.enabledScopes || '').trim();
      const resolvedScope = rawScope
        ? rawScope.replace(/\{subdomain\}/gi, cleanSubdomain || 'sharepoint')
        : cleanSubdomain
        ? `openid offline_access https://${cleanSubdomain}.sharepoint.com/.default`
        : 'openid offline_access';
      return {
        subdomain: cleanSubdomain,
        clientId: (raw.clientId || '').trim(),
        clientSecret: (raw.clientSecret || secret).trim(),
        ...(cleanAzureTenant
          ? {
              authUrl: `https://login.microsoftonline.com/${encodeURIComponent(cleanAzureTenant)}/oauth2/v2.0/authorize`,
              accessTokenUrl: `https://login.microsoftonline.com/${encodeURIComponent(cleanAzureTenant)}/oauth2/v2.0/token`,
            }
          : {}),
        customScopes: true,
        enabledScopes: resolvedScope,
        ...(raw.oauthTokenData
          ? { oauthTokenData: raw.oauthTokenData }
          : raw.refreshToken
          ? { oauthTokenData: { refresh_token: raw.refreshToken, token_type: 'Bearer' } }
          : {}),
      };
    }
    case 'teams': {
      if (authMode === 'oauth2') {
        const cleanAzureTenant = String(raw.azureTenantId || raw.tenantId || 'common').trim() || 'common';
        return {
          clientId: (raw.clientId || '').trim(),
          clientSecret: (raw.clientSecret || secret).trim(),
          authUrl: `https://login.microsoftonline.com/${encodeURIComponent(cleanAzureTenant)}/oauth2/v2.0/authorize`,
          accessTokenUrl: `https://login.microsoftonline.com/${encodeURIComponent(cleanAzureTenant)}/oauth2/v2.0/token`,
          ...(raw.oauthTokenData
            ? { oauthTokenData: raw.oauthTokenData }
            : raw.refreshToken
            ? { oauthTokenData: { refresh_token: raw.refreshToken, token_type: 'Bearer' } }
            : {}),
        };
      }
      return { name: 'Authorization', value: (raw.webhookUrl || secret).trim() };
    }
    case 'slack':
      if (authMode === 'bot_token') {
        return {
          accessToken: (raw.accessToken || secret).trim(),
          signatureSecret: (raw.signatureSecret || '').trim(),
        };
      }
      return { name: 'Authorization', value: (raw.webhookUrl || secret).trim() };
    case 'jira': {
      const rawDomain = (raw.domain || raw.target_resource || raw.endpoint || '').trim().replace(/\/+$/, '');
      const domain = rawDomain && !rawDomain.startsWith('http') ? `https://${rawDomain}` : rawDomain;
      return {
        email: (raw.email || raw.username || '').trim(),
        apiToken: secret,
        domain,
      };
    }
    case 'servicenow':
      return {
        user: (raw.email || raw.username || '').trim(),
        password: secret,
      };
    case 'freshservice':
    case 'greythr':
    case 'zoho_people':
      return {
        name: 'Authorization',
        value: secret.startsWith('Bearer ') || secret.startsWith('Zoho-oauthtoken ')
          ? secret
          : `Bearer ${secret}`,
      };
    default:
      return { name: 'Authorization', value: secret, ...raw };
  }
}

/**
 * Ensures the tenant has a dedicated folder in n8n (`<CompanyName>_HR_Agent`).
 * Verifies any cached folderId still exists in n8n; recreates it if deleted.
 */
export async function ensureTenantFolder(tenant) {
  if (!isN8nApiConfigured()) return null;

  const projectId = getN8nProjectId();
  if (tenant.n8n_folder_id) {
    try {
      const listRes = await n8nRequest(`/projects/${projectId}/folders?limit=100`, { method: 'GET' });
      const folders = listRes?.data || listRes || [];
      if (Array.isArray(folders) && folders.some((f) => f.id === tenant.n8n_folder_id)) {
        return tenant.n8n_folder_id;
      }
    } catch (e) {
      // Fall through and create a fresh folder
    }
  }

  const folderName = buildTenantResourceName(tenant.company_name, 'HR_Agent');
  const res = await n8nRequest(`/projects/${projectId}/folders`, {
    method: 'POST',
    body: JSON.stringify({ name: folderName }),
  });
  return res?.id || res?.data?.id || null;
}

/**
 * Creates a tenant-prefixed credential in n8n Credential Manager.
 */
export async function createTenantCredential(tenant, { provider, authMode, credentialData }) {
  const credentialName = buildTenantResourceName(tenant.company_name, provider.toUpperCase());
  const credentialType = resolveN8nCredentialType(provider, authMode);
  const mappedData = mapCredentialDataForN8n(provider, authMode, credentialData);

  if (!isN8nApiConfigured()) {
    return {
      credentialName,
      credentialType,
      n8nCredentialId: null,
      mode: 'local_saved',
    };
  }

  const res = await n8nRequest('/credentials', {
    method: 'POST',
    body: JSON.stringify({
      name: credentialName,
      type: credentialType,
      data: mappedData,
    }),
  });

  return {
    credentialName,
    credentialType,
    n8nCredentialId: res?.id || res?.data?.id || null,
    mode: 'n8n_live',
  };
}

/**
 * Updates an existing credential in n8n Credential Manager.
 */
export async function updateTenantCredential(n8nCredentialId, tenant, { provider, authMode, credentialData }) {
  const credentialName = buildTenantResourceName(tenant.company_name, provider.toUpperCase());
  const credentialType = resolveN8nCredentialType(provider, authMode);
  const mappedData = mapCredentialDataForN8n(provider, authMode, credentialData);

  if (!n8nCredentialId || !isN8nApiConfigured()) {
    return createTenantCredential(tenant, { provider, authMode, credentialData });
  }

  await n8nRequest(`/credentials/${n8nCredentialId}`, {
    method: 'PATCH',
    body: JSON.stringify({
      name: credentialName,
      type: credentialType,
      data: mappedData,
    }),
  });

  return {
    credentialName,
    credentialType,
    n8nCredentialId,
    mode: 'n8n_live',
  };
}

/**
 * Live-verifies API keys/tokens against the provider before marking a connector as Connected.
 */
export async function verifyConnectorCredentials(provider, authMode, raw = {}) {
  const secret = (raw.secret || raw.apiKey || raw.accessToken || raw.privateKey || raw.clientSecret || '').trim();
  if (!secret) return { verified: true };

  const checkEndpoints = {
    pinecone: { url: 'https://api.pinecone.io/indexes', headers: { 'Api-Key': secret } },
    gemini: { url: `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(secret)}`, headers: {} },
    gemini_embed: { url: `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(secret)}`, headers: {} },
    openai: { url: 'https://api.openai.com/v1/models', headers: { Authorization: `Bearer ${secret}` } },
    openai_embed: { url: 'https://api.openai.com/v1/models', headers: { Authorization: `Bearer ${secret}` } },
    claude: { url: 'https://api.anthropic.com/v1/models', headers: { 'x-api-key': secret, 'anthropic-version': '2023-06-01' } },
    mistral: { url: 'https://api.mistral.ai/v1/models', headers: { Authorization: `Bearer ${secret}` } },
    mistral_embed: { url: 'https://api.mistral.ai/v1/models', headers: { Authorization: `Bearer ${secret}` } },
    openrouter: { url: 'https://openrouter.ai/api/v1/auth/key', headers: { Authorization: `Bearer ${secret}` } },
    cohere_embed: { url: 'https://api.cohere.com/v1/models', headers: { Authorization: `Bearer ${secret}` } },
  };

  if (provider === 'supabase') {
    const cleanHost = String(raw.endpoint || raw.host || '').trim().replace(/\/+$/, '');
    if (!cleanHost) {
      throw new Error('Supabase Project URL (Host) is required.');
    }
    const res = await fetch(`${cleanHost}/rest/v1/`, {
      method: 'GET',
      headers: {
        apikey: secret,
        Authorization: `Bearer ${secret}`,
      },
    });
    if (res.status === 401 || res.status === 403) {
      throw new Error(`Supabase rejected the Secret Key (${res.status} Unauthorized). Please verify your Project URL and Service Role / Secret key.`);
    }
    if (!res.ok) {
      throw new Error(`Supabase connection check failed (HTTP ${res.status}). Please verify your Project URL.`);
    }
    return { verified: true };
  }

  if (provider === 'slack' && authMode === 'bot_token') {
    const res = await fetch('https://slack.com/api/auth.test', {
      method: 'POST',
      headers: { Authorization: `Bearer ${secret}` },
    });
    const data = await res.json().catch(() => ({}));
    if (!data.ok) {
      throw new Error(`Slack rejected the Bot Token (${data.error || 'invalid_auth'}). Please check your token.`);
    }
    return { verified: true };
  }

  if (provider === 'jira') {
    const rawDomain = String(raw.domain || raw.target_resource || raw.endpoint || '').trim().replace(/\/+$/, '');
    const domain = rawDomain && !rawDomain.startsWith('http') ? `https://${rawDomain}` : rawDomain;
    const email = String(raw.email || raw.username || '').trim();
    if (!domain || !email) {
      throw new Error('Jira Site URL and Atlassian Account Email are required.');
    }
    const basic = Buffer.from(`${email}:${secret}`).toString('base64');
    let res;
    try {
      res = await fetch(`${domain}/rest/api/3/myself`, {
        method: 'GET',
        headers: { Authorization: `Basic ${basic}`, Accept: 'application/json' },
      });
    } catch (netErr) {
      throw new Error(`Could not reach Jira Site URL (${domain}): ${netErr.message}`);
    }
    if (res.status === 401 || res.status === 403) {
      throw new Error(`Jira rejected the Email or API Token (${res.status} Unauthorized). Please verify your credentials.`);
    }
    if (!res.ok) {
      throw new Error(`Jira connection check failed (HTTP ${res.status}). Please verify your Jira Site URL.`);
    }
    return { verified: true };
  }

  if (provider === 'servicenow') {
    const rawDomain = String(raw.domain || raw.target_resource || raw.endpoint || '').trim().replace(/\/+$/, '');
    const domain = rawDomain && !rawDomain.startsWith('http') ? `https://${rawDomain}` : rawDomain;
    const username = String(raw.username || raw.email || '').trim();
    if (!domain || !username) {
      throw new Error('ServiceNow Instance URL and Username are required.');
    }
    const basic = Buffer.from(`${username}:${secret}`).toString('base64');
    const res = await fetch(`${domain}/api/now/table/sys_user?sysparm_limit=1`, {
      method: 'GET',
      headers: { Authorization: `Basic ${basic}`, Accept: 'application/json' },
    });
    if (res.status === 401 || res.status === 403) {
      throw new Error(`ServiceNow rejected the credentials (${res.status} Unauthorized).`);
    }
    if (!res.ok) {
      throw new Error(`ServiceNow connection check failed (HTTP ${res.status}). Please verify your Instance URL.`);
    }
    return { verified: true };
  }

  if (provider === 'freshservice') {
    const rawDomain = String(raw.domain || raw.target_resource || raw.endpoint || '').trim().replace(/\/+$/, '');
    const domain = rawDomain && !rawDomain.startsWith('http') ? `https://${rawDomain}` : rawDomain;
    if (!domain) {
      throw new Error('Freshservice Domain URL is required.');
    }
    const basic = Buffer.from(`${secret}:X`).toString('base64');
    const res = await fetch(`${domain}/api/v2/agents?per_page=1`, {
      method: 'GET',
      headers: { Authorization: `Basic ${basic}`, Accept: 'application/json' },
    });
    if (res.status === 401 || res.status === 403) {
      throw new Error(`Freshservice rejected the API Key (${res.status} Unauthorized).`);
    }
    if (!res.ok) {
      throw new Error(`Freshservice connection check failed (HTTP ${res.status}). Please verify your Domain URL.`);
    }
    return { verified: true };
  }

  const target = checkEndpoints[provider];
  if (!target) return { verified: true };

  const res = await fetch(target.url, { method: 'GET', headers: target.headers });
  if (res.status === 401 || res.status === 403) {
    throw new Error(`${provider.toUpperCase()} rejected the API key (${res.status} Unauthorized). Please verify your key and try again.`);
  }
  return { verified: true };
}

/**
 * Clones a template workflow into the tenant's n8n folder with `<CompanyName>_...` naming
 * and binds tenant isolation overrides (Pinecone namespace, credential ID, company name).
 */
export async function cloneTemplateWorkflowForTenant(tenant, folderId, templateKey, overrides = {}) {
  const templateId = TEMPLATE_WORKFLOWS[templateKey];
  if (!templateId || !isN8nApiConfigured()) return null;

  const tpl = await n8nRequest(`/workflows/${templateId}`, { method: 'GET' });
  const wfData = tpl?.data || tpl;
  if (!wfData?.nodes) return null;

  const baseName = (wfData.name || templateKey).replace(/^Template[\s_]+/i, '');
  const tenantWfName = buildTenantResourceName(tenant.company_name, baseName);

  const patchedNodes = wfData.nodes.map((node) => {
    const nextNode = { ...node };
    if (overrides.credentialType && overrides.credentialId && nextNode.credentials?.[overrides.credentialType]) {
      nextNode.credentials = {
        ...nextNode.credentials,
        [overrides.credentialType]: {
          id: overrides.credentialId,
          name: overrides.credentialName || tenantWfName,
        },
      };
    }
    if (nextNode.type?.includes('vectorStorePinecone') && tenant.pinecone_namespace) {
      nextNode.parameters = {
        ...nextNode.parameters,
        options: {
          ...(nextNode.parameters?.options || {}),
          pineconeNamespace: tenant.pinecone_namespace,
        },
      };
    }
    return nextNode;
  });

  const payload = {
    name: tenantWfName,
    nodes: patchedNodes,
    connections: wfData.connections || {},
    settings: wfData.settings || { executionOrder: 'v1' },
    ...(folderId ? { parentFolderId: folderId } : {}),
  };

  const created = await n8nRequest('/workflows', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return {
    n8nWorkflowId: created?.id || created?.data?.id || null,
    workflowName: tenantWfName,
  };
}

/**
 * Deletes a tenant's credential from n8n when disconnected.
 */
export async function deleteTenantCredential(n8nCredentialId) {
  if (!n8nCredentialId || !isN8nApiConfigured()) return { skipped: true };
  try {
    await n8nRequest(`/credentials/${n8nCredentialId}`, { method: 'DELETE' });
    return { deleted: true };
  } catch (err) {
    return { deleted: false, error: err.message };
  }
}

const LLM_NODE_SPECS = {
  gemini: {
    type: '@n8n/n8n-nodes-langchain.lmChatGoogleGemini',
    typeVersion: 1.1,
    buildParams: (model) => ({ modelName: model || 'models/gemini-2.5-flash', options: {} }),
  },
  openai: {
    type: '@n8n/n8n-nodes-langchain.lmChatOpenAi',
    typeVersion: 1.2,
    buildParams: (model) => ({ model: { __rl: true, mode: 'list', value: model || 'gpt-4o-mini' }, options: {} }),
  },
  claude: {
    type: '@n8n/n8n-nodes-langchain.lmChatAnthropic',
    typeVersion: 1.3,
    buildParams: (model) => ({ model: { __rl: true, mode: 'list', value: model || 'claude-3-5-sonnet-latest' }, options: {} }),
  },
  mistral: {
    type: '@n8n/n8n-nodes-langchain.lmChatMistralCloud',
    typeVersion: 1,
    buildParams: (model) => ({ model: model || 'mistral-large-latest', options: {} }),
  },
  openrouter: {
    type: '@n8n/n8n-nodes-langchain.lmChatOpenRouter',
    typeVersion: 1,
    buildParams: (model) => ({ model: model || 'google/gemini-2.5-flash', options: {} }),
  },
};

const EMBEDDING_NODE_SPECS = {
  gemini_embed: {
    type: '@n8n/n8n-nodes-langchain.embeddingsGoogleGemini',
    typeVersion: 1,
    buildParams: (model) => ({ modelName: model || 'models/gemini-embedding-001' }),
  },
  openai_embed: {
    type: '@n8n/n8n-nodes-langchain.embeddingsOpenAi',
    typeVersion: 1.2,
    buildParams: (model) => ({ model: model || 'text-embedding-3-small', options: {} }),
  },
  mistral_embed: {
    type: '@n8n/n8n-nodes-langchain.embeddingsMistralCloud',
    typeVersion: 1,
    buildParams: (model) => ({ model: model || 'mistral-embed', options: {} }),
  },
  cohere_embed: {
    type: '@n8n/n8n-nodes-langchain.embeddingsCohere',
    typeVersion: 1,
    buildParams: (model) => ({ modelName: model || 'embed-english-v3.0' }),
  },
};

/**
 * Helper to patch LLM / Embedding / Vector / Source credentials & node types on a cloned workflow's nodes.
 */
function patchNodesForTenant(nodes, tenant, connMap, overrides = {}) {
  const sourceConn = connMap.source_drive;
  const vectorConn = connMap.vector_db;
  const llmConn = connMap.llm;
  const embedConn = connMap.embedding;
  const channelConn = connMap.channel;
  const itsmConn = connMap.itsm;
  const hrmsConn = connMap.hrms;
  const teamsChannelConn = connMap._channelByProvider?.teams || (channelConn?.provider === 'teams' ? channelConn : null);
  const slackChannelConn = connMap._channelByProvider?.slack || (channelConn?.provider === 'slack' ? channelConn : null);

  return (nodes || []).map((node) => {
    const nextNode = JSON.parse(JSON.stringify(node));
    const nType = nextNode.type || '';

    // 1. Patch Vector Store (Pinecone or swap to Supabase Vector Store when Supabase is selected)
    if (nType.includes('vectorStorePinecone') || nType.includes('vectorStoreSupabase')) {
      const baseNs = tenant.pinecone_namespace || 'default_namespace';
      const existingNs = nextNode.parameters?.options?.pineconeNamespace;
      const isTicketCache = existingNs === 'tickets_cache' || overrides.templateKey === 'duplicateTicketCheck';
      const isSemanticCache = existingNs === 'qa_cache' || String(nextNode.name || '').toLowerCase().includes('cache');
      const resolvedNs = isTicketCache
        ? `${baseNs}_tickets`
        : isSemanticCache
        ? `${baseNs}_qa_cache`
        : baseNs;

      if (vectorConn?.provider === 'supabase') {
        nextNode.type = '@n8n/n8n-nodes-langchain.vectorStoreSupabase';
        nextNode.typeVersion = 1.4;
        if (vectorConn.n8n_credential_id) {
          nextNode.credentials = {
            supabaseApi: { id: vectorConn.n8n_credential_id, name: vectorConn.credential_name },
          };
        }
        const tableVal = String(vectorConn.target_resource || 'documents').trim() || 'documents';
        const prevParams = nextNode.parameters || {};
        const modeVal = prevParams.mode || 'insert';
        const isQueryMode = modeVal === 'load' || modeVal === 'retrieve' || modeVal === 'retrieve-as-tool';
        nextNode.parameters = {
          mode: modeVal,
          tableName: { __rl: true, mode: 'id', value: tableVal },
          ...(prevParams.prompt !== undefined ? { prompt: prevParams.prompt } : {}),
          ...(prevParams.id !== undefined ? { id: prevParams.id } : {}),
          ...(prevParams.toolDescription ? { toolDescription: prevParams.toolDescription } : {}),
          ...(prevParams.topK !== undefined ? { topK: prevParams.topK } : {}),
          ...(prevParams.useReranker !== undefined && embedConn?.provider === 'cohere_embed'
            ? { useReranker: prevParams.useReranker }
            : {}),
          options: {
            queryName: 'match_documents',
            ...(isQueryMode
              ? { metadata: { metadataValues: [{ name: 'namespace', value: resolvedNs }] } }
              : {}),
          },
        };
      } else {
        if (vectorConn?.n8n_credential_id) {
          nextNode.credentials = {
            pineconeApi: { id: vectorConn.n8n_credential_id, name: vectorConn.credential_name },
          };
        }
        if (vectorConn?.target_resource) {
          nextNode.parameters = {
            ...nextNode.parameters,
            pineconeIndex: { __rl: true, value: vectorConn.target_resource, mode: 'list', cachedResultName: vectorConn.target_resource },
          };
        }
        if (tenant.pinecone_namespace) {
          nextNode.parameters = {
            ...nextNode.parameters,
            options: {
              ...(nextNode.parameters?.options || {}),
              pineconeNamespace: resolvedNs,
            },
          };
        }
        // Disable Cohere reranker if tenant has not configured Cohere
        if (embedConn?.provider !== 'cohere_embed' && nextNode.parameters?.useReranker) {
          nextNode.parameters.useReranker = false;
        }
      }
    }

    // 1b. Tag Document Data Loaders with namespace metadata when Supabase is selected
    if (vectorConn?.provider === 'supabase' && nType.includes('documentDefaultDataLoader')) {
      const baseNs = tenant.pinecone_namespace || 'default_namespace';
      const loaderNs =
        overrides.templateKey === 'duplicateTicketCheck'
          ? `${baseNs}_tickets`
          : overrides.templateKey === 'vectorSearch' || String(nextNode.name || '').toLowerCase().includes('cache')
          ? `${baseNs}_qa_cache`
          : baseNs;
      const prevOpts = nextNode.parameters?.options || {};
      const existingMeta = Array.isArray(prevOpts.metadata?.metadataValues)
        ? prevOpts.metadata.metadataValues.filter((m) => m && m.name && m.name !== 'namespace')
        : [];
      nextNode.parameters = {
        ...nextNode.parameters,
        options: {
          ...prevOpts,
          metadata: {
            ...(prevOpts.metadata || {}),
            metadataValues: [...existingMeta, { name: 'namespace', value: loaderNs }],
          },
        },
      };
    }

    // 2. Replace Embedding Model Node Type + Credentials + Model
    if (nType.includes('embeddings') && embedConn) {
      const embedCredType = resolveN8nCredentialType(embedConn.provider, embedConn.auth_mode);
      const embedSpec = EMBEDDING_NODE_SPECS[embedConn.provider];
      if (embedSpec) {
        nextNode.type = embedSpec.type;
        nextNode.typeVersion = embedSpec.typeVersion;
        nextNode.parameters = embedSpec.buildParams(embedConn.target_resource);
      } else if (embedConn.target_resource) {
        nextNode.parameters = { ...nextNode.parameters, modelName: embedConn.target_resource };
      }
      if (embedConn.n8n_credential_id) {
        nextNode.credentials = {
          [embedCredType]: { id: embedConn.n8n_credential_id, name: embedConn.credential_name },
        };
      }
    }

    // 3. Replace ALL LLM Chat Model Nodes (Primary, Query Rewriter, Fallback) with Tenant's Configured LLM
    if (nType.includes('lmChat') && llmConn) {
      const llmCredType = resolveN8nCredentialType(llmConn.provider, llmConn.auth_mode);
      const llmSpec = LLM_NODE_SPECS[llmConn.provider];
      if (llmSpec) {
        nextNode.type = llmSpec.type;
        nextNode.typeVersion = llmSpec.typeVersion;
        nextNode.parameters = llmSpec.buildParams(llmConn.target_resource);
      } else if (llmConn.target_resource) {
        nextNode.parameters = {
          ...nextNode.parameters,
          modelName: llmConn.target_resource,
          model: llmConn.target_resource,
        };
      }
      if (llmConn.n8n_credential_id) {
        nextNode.credentials = {
          [llmCredType]: { id: llmConn.n8n_credential_id, name: llmConn.credential_name },
        };
      }
    }

    // 4. Patch AI Agent System Prompt with Tenant Company Name
    if (nType.includes('agent') && nextNode.parameters?.options?.systemMessage && tenant.company_name) {
      nextNode.parameters.options.systemMessage = nextNode.parameters.options.systemMessage
        .replace(/TGH Software Solutions/g, tenant.company_name)
        .replace(/TGH Internal HR Bot/g, `${tenant.company_name} Internal HR Bot`)
        .replace(/TGH HR/g, `${tenant.company_name} HR`);
    }

    // 5. Patch ALL configured Source Drive Credentials + Folder / File Scope (Google Drive + SharePoint + S3)
    const sourceByProvider = connMap._sourceByProvider || {};
    const matchedSource =
      (nType === 'n8n-nodes-base.googleDrive' && (sourceByProvider.google_drive || (sourceConn?.provider === 'google_drive' ? sourceConn : null))) ||
      (nType === 'n8n-nodes-base.microsoftSharePoint' && (sourceByProvider.sharepoint || (sourceConn?.provider === 'sharepoint' ? sourceConn : null))) ||
      (nType === 'n8n-nodes-base.awsS3' && (sourceByProvider.aws_s3 || (sourceConn?.provider === 'aws_s3' ? sourceConn : null))) ||
      null;

    if (matchedSource?.n8n_credential_id) {
      const srcCredType = resolveN8nCredentialType(matchedSource.provider, matchedSource.auth_mode);
      nextNode.credentials = {
        [srcCredType]: { id: matchedSource.n8n_credential_id, name: matchedSource.credential_name },
      };
      const rawTarget = String(matchedSource.target_resource || '').trim();
      const driveIdMatch = rawTarget.match(/(?:folders\/|file\/d\/|id=)([a-zA-Z0-9_-]{10,})/);
      const cleanFolderId = driveIdMatch ? driveIdMatch[1] : rawTarget;
      const firstSelected = Array.isArray(matchedSource.selected_files) ? matchedSource.selected_files[0] : null;

      if (matchedSource.provider === 'google_drive') {
        nextNode.parameters = {
          ...nextNode.parameters,
          ...(matchedSource.auth_mode === 'service_account' ? { authentication: 'serviceAccount' } : {}),
          ...(firstSelected?.id
            ? { fileId: { __rl: true, mode: 'id', value: firstSelected.id, cachedResultName: firstSelected.name || '' } }
            : cleanFolderId
            ? { folderId: { __rl: true, mode: 'id', value: cleanFolderId } }
            : {}),
        };
      } else if (matchedSource.provider === 'sharepoint') {
        const spParentFolder = firstSelected?.parentFolderId || rawTarget || 'root';
        nextNode.parameters = {
          ...nextNode.parameters,
          folder: { __rl: true, mode: 'id', value: spParentFolder },
        };
      }
    }

    // Rebind SharePoint HTTP Request node (`Fetching File Data from Folder ID`) to tenant's SharePoint credential & SharePoint _api/v2.0 audience
    const matchedSp = sourceByProvider.sharepoint || (sourceConn?.provider === 'sharepoint' ? sourceConn : null);
    if (
      matchedSp?.n8n_credential_id &&
      nType === 'n8n-nodes-base.httpRequest' &&
      (String(nextNode.parameters?.url || '').includes('graph.microsoft.com/v1.0/sites/') || nextNode.name === 'Fetching File Data from Folder ID')
    ) {
      const spCredType = resolveN8nCredentialType(matchedSp.provider, matchedSp.auth_mode);
      const spSubMatch = String(matchedSp.config_summary || matchedSp.subdomain || '').match(/([a-zA-Z0-9-]+)\.sharepoint\.com/i);
      const spSubdomain = (matchedSp.subdomain || (spSubMatch ? spSubMatch[1] : '') || 'sharepoint').trim();
      const spFirstSelected = Array.isArray(matchedSp.selected_files) ? matchedSp.selected_files[0] : null;
      const spFolder = String(spFirstSelected?.parentFolderId || matchedSp.target_resource || 'root').trim() || 'root';
      const spListUrl = spFolder === 'root'
        ? `https://${spSubdomain}.sharepoint.com/_api/v2.0/drive/root/children`
        : `https://${spSubdomain}.sharepoint.com/_api/v2.0/drive/items/${encodeURIComponent(spFolder)}/children`;

      nextNode.parameters = {
        ...nextNode.parameters,
        url: spListUrl,
        nodeCredentialType: spCredType,
      };
      nextNode.credentials = {
        [spCredType]: { id: matchedSp.n8n_credential_id, name: matchedSp.credential_name },
      };
    }

    // 6. Patch Channel Credentials (Microsoft Teams or Slack — including converting Send_Alerts to Slack when Slack is configured)
    if (channelConn?.n8n_credential_id) {
      const chCredType = resolveN8nCredentialType(channelConn.provider, channelConn.auth_mode);
      if (teamsChannelConn?.n8n_credential_id && nType.includes('microsoftTeams')) {
        nextNode.credentials = {
          microsoftTeamsOAuth2Api: { id: teamsChannelConn.n8n_credential_id, name: teamsChannelConn.credential_name },
        };
        if (teamsChannelConn.target_resource?.includes('@thread') && typeof nextNode.parameters?.chatId?.value === 'string' && !nextNode.parameters.chatId.value.startsWith('=')) {
          nextNode.parameters.chatId = {
            __rl: true,
            mode: 'id',
            value: teamsChannelConn.target_resource,
          };
        }
      }
      if (slackChannelConn?.n8n_credential_id && (nType === 'n8n-nodes-base.slack' || nType === 'n8n-nodes-base.slackTrigger')) {
        const slCredType = resolveN8nCredentialType(slackChannelConn.provider, slackChannelConn.auth_mode);
        nextNode.credentials = {
          [slCredType]: { id: slackChannelConn.n8n_credential_id, name: slackChannelConn.credential_name },
        };
        if (slackChannelConn.target_resource && nextNode.parameters?.channelId) {
          nextNode.parameters.channelId = {
            __rl: true,
            mode: 'name',
            value: slackChannelConn.target_resource.replace(/^#/, ''),
          };
        }
      } else if (channelConn.provider === 'slack' && overrides.templateKey === 'alerts' && nType.includes('microsoftTeams')) {
        // Convert Teams alert node in MWF_Send_Alerts to Slack when Slack is the tenant's configured channel (keep node name so Webhook connection stays valid)
        nextNode.type = 'n8n-nodes-base.slack';
        nextNode.typeVersion = 2.2;
        nextNode.credentials = {
          [chCredType]: { id: channelConn.n8n_credential_id, name: channelConn.credential_name },
        };
        nextNode.parameters = {
          resource: 'message',
          operation: 'post',
          select: 'channel',
          channelId: {
            __rl: true,
            mode: 'name',
            value: (channelConn.target_resource || 'general').replace(/^#/, ''),
          },
          text: '={{ $json.body.summary }}',
          otherOptions: {},
        };
      }
    }

    // Rebind Teams Graph HTTP Request nodes (e.g. Fetch Message Details, Fetch Image Details, Teams user lookup)
    if (
      teamsChannelConn?.n8n_credential_id &&
      nType === 'n8n-nodes-base.httpRequest' &&
      (
        nextNode.parameters?.nodeCredentialType === 'microsoftTeamsOAuth2Api' ||
        Boolean(nextNode.credentials?.microsoftTeamsOAuth2Api) ||
        String(nextNode.parameters?.url || '').includes('graph.microsoft.com/v1.0/chats/') ||
        String(nextNode.parameters?.url || '').includes('graph.microsoft.com/v1.0/users/')
      ) &&
      !String(nextNode.parameters?.url || '').includes('sharepoint')
    ) {
      nextNode.parameters = {
        ...nextNode.parameters,
        authentication: 'predefinedCredentialType',
        nodeCredentialType: 'microsoftTeamsOAuth2Api',
      };
      nextNode.credentials = {
        microsoftTeamsOAuth2Api: { id: teamsChannelConn.n8n_credential_id, name: teamsChannelConn.credential_name },
      };
    }

    // 6b. Patch Ticketing / ITSM Credentials & URLs (Jira / ServiceNow / Freshservice)
    if (itsmConn?.n8n_credential_id) {
      if (itsmConn.provider === 'jira' && nType === 'n8n-nodes-base.jira') {
        const jiraCredType = itsmConn.credential_type || resolveN8nCredentialType(itsmConn.provider, itsmConn.auth_mode);
        nextNode.credentials = {
          [jiraCredType]: { id: itsmConn.n8n_credential_id, name: itsmConn.credential_name },
        };
      }
      if (itsmConn.provider === 'jira' && itsmConn.target_resource) {
        const jiraBaseUrl = String(itsmConn.target_resource).trim().replace(/\/+$/, '');
        if (nextNode.parameters?.message && typeof nextNode.parameters.message === 'string') {
          nextNode.parameters.message = nextNode.parameters.message.replace(/https:\/\/ram25tgh\.atlassian\.net/g, jiraBaseUrl);
        }
        if (nextNode.parameters?.text && typeof nextNode.parameters.text === 'string') {
          nextNode.parameters.text = nextNode.parameters.text.replace(/https:\/\/ram25tgh\.atlassian\.net/g, jiraBaseUrl);
        }
        if (nextNode.parameters?.columns?.value?.JIRA_URL && typeof nextNode.parameters.columns.value.JIRA_URL === 'string') {
          nextNode.parameters.columns.value.JIRA_URL = nextNode.parameters.columns.value.JIRA_URL.replace(/https:\/\/ram25tgh\.atlassian\.net/g, jiraBaseUrl);
        }
        if (nextNode.parameters?.workflowInputs?.value?.ticket_url && typeof nextNode.parameters.workflowInputs.value.ticket_url === 'string') {
          nextNode.parameters.workflowInputs.value.ticket_url = nextNode.parameters.workflowInputs.value.ticket_url.replace(/https:\/\/ram25tgh\.atlassian\.net/g, jiraBaseUrl);
        }
      }
    }

    // 6c. Patch HRMS Credentials (GreytHR / Zoho People)
    if (hrmsConn?.n8n_credential_id && nType === 'n8n-nodes-base.httpRequest') {
      const reqUrl = String(nextNode.parameters?.url || '');
      if (hrmsConn.provider === 'greythr' && reqUrl.includes('api.greythr.com') && nextNode.credentials) {
        const credKey = Object.keys(nextNode.credentials)[0] || resolveN8nCredentialType(hrmsConn.provider, hrmsConn.auth_mode);
        nextNode.credentials = {
          [credKey]: { id: hrmsConn.n8n_credential_id, name: hrmsConn.credential_name },
        };
      }
    }

    // 6d. Inject Tenant_ID into HR_AGENT_AUDIT_LOG Data Table inserts & filters
    if (nType === 'n8n-nodes-base.dataTable' && tenant.company_name) {
      const tableId = nextNode.parameters?.dataTableId?.value;
      const tableName = nextNode.parameters?.dataTableId?.cachedResultName;
      if (tableId === '0Xa3cI3xvJp6UKV4' || tableName === 'HR_AGENT_AUDIT_LOG') {
        const op = nextNode.parameters?.operation || 'insert';
        if ((op === 'insert' || op === 'upsert') && nextNode.parameters?.columns?.value) {
          nextNode.parameters.columns.value = {
            ...nextNode.parameters.columns.value,
            Tenant_ID: tenant.company_name,
          };
        }
        if (op === 'get' && overrides.templateKey === 'jiraStatusSync') {
          const existingConds = Array.isArray(nextNode.parameters?.filters?.conditions)
            ? nextNode.parameters.filters.conditions
            : [];
          if (!existingConds.some((c) => c.keyName === 'Tenant_ID')) {
            nextNode.parameters.filters = {
              ...(nextNode.parameters.filters || {}),
              conditions: [
                ...existingConds,
                { keyName: 'Tenant_ID', condition: 'eq', keyValue: tenant.company_name },
              ],
            };
          }
        }
      }
    }

    // 7. Re-link tenant-specific Execute Workflow sub-workflow references (keep common ones like SWF_AI_Token_Consumption & SWF_Check_Tokens shared)
    if (nType === 'n8n-nodes-base.executeWorkflow') {
      const currentVal = nextNode.parameters?.workflowId?.value || nextNode.parameters?.workflowId;
      const rebindSubflow = (targetId, targetName) => {
        nextNode.parameters = {
          ...nextNode.parameters,
          workflowId: {
            __rl: true,
            value: targetId,
            mode: 'id',
            cachedResultName: targetName || '',
          },
        };
      };

      if (overrides.vectorSearchWorkflowId && (currentVal === TEMPLATE_WORKFLOWS.vectorSearch || currentVal === 'lH0zvCgoFjbiDhdB' || currentVal === 'xLivs2IwC6Fn3qV9')) {
        rebindSubflow(overrides.vectorSearchWorkflowId, overrides.vectorSearchWorkflowName);
      } else if (overrides.notifyCustomerWorkflowId && (currentVal === TEMPLATE_WORKFLOWS.notifyCustomer || currentVal === '9NtwBk4tc8mpAhUe')) {
        rebindSubflow(overrides.notifyCustomerWorkflowId, overrides.notifyCustomerWorkflowName);
      } else if (overrides.returnNotifyCustomerWorkflowId && (currentVal === TEMPLATE_WORKFLOWS.returnNotifyCustomer || currentVal === 'kOiCUxOhf0VMVoan')) {
        rebindSubflow(overrides.returnNotifyCustomerWorkflowId, overrides.returnNotifyCustomerWorkflowName);
      } else if (overrides.duplicateTicketCheckWorkflowId && currentVal === TEMPLATE_WORKFLOWS.duplicateTicketCheck) {
        rebindSubflow(overrides.duplicateTicketCheckWorkflowId, overrides.duplicateTicketCheckWorkflowName);
      }
    }

    return nextNode;
  });
}

/**
 * Full Stage 2 Deployment: Ensures tenant n8n folder exists, clones all 4 tenant workflows
 * from `Template_HR Agent`, wires every configured credential & namespace, and activates them.
 */
export async function deployTenantWorkflows(tenant, connectors = []) {
  if (!isN8nApiConfigured()) {
    throw new Error('N8N_API_KEY is not configured in server .env.');
  }

  const folderId = await ensureTenantFolder(tenant);
  const connMap = { _sourceByProvider: {}, _channelByProvider: {} };
  for (const c of connectors) {
    if (!connMap[c.category]) connMap[c.category] = c;
    if (c.category === 'source_drive' && !connMap._sourceByProvider[c.provider]) {
      connMap._sourceByProvider[c.provider] = c;
    }
    if (c.category === 'channel' && !connMap._channelByProvider[c.provider]) {
      connMap._channelByProvider[c.provider] = c;
    }
  }

  const deployed = [];

  const deployOne = async (templateKey, overrides = {}, activate = false) => {
    const templateId = TEMPLATE_WORKFLOWS[templateKey];
    const tpl = await n8nRequest(`/workflows/${templateId}`, { method: 'GET' });
    const wfData = tpl?.data || tpl;
    if (!wfData?.nodes) throw new Error(`Template workflow ${templateKey} (${templateId}) could not be loaded.`);

    const baseName = (wfData.name || templateKey).replace(/^Template[\s_]+/i, '').replace(/\s+copy$/i, '').trim();
    const tenantWfName = buildTenantResourceName(tenant.company_name, baseName);
    let patchedNodes = patchNodesForTenant(wfData.nodes, tenant, connMap, { ...overrides, templateKey });
    let patchedConnections = JSON.parse(JSON.stringify(wfData.connections || {}));

    // Fan out ingestion trigger to all configured data sources (Google Drive + SharePoint in parallel into same Pinecone namespace)
    if (templateKey === 'ingestion') {
      const triggerNode = patchedNodes.find((n) => (n.type || '').includes('Trigger') || (n.type || '').includes('manualTrigger'));
      if (triggerNode) {
        const branchTargets = [];
        if (connMap._sourceByProvider.sharepoint && patchedNodes.some((n) => n.name === 'Fetching File Data from Folder ID')) {
          branchTargets.push({ node: 'Fetching File Data from Folder ID', type: 'main', index: 0 });
        }
        if (connMap._sourceByProvider.google_drive) {
          const gDriveNode = patchedNodes.find((n) => n.type === 'n8n-nodes-base.googleDrive');
          if (gDriveNode) {
            branchTargets.push({ node: gDriveNode.name, type: 'main', index: 0 });
          }
        }
        if (branchTargets.length > 0) {
          patchedConnections[triggerNode.name] = { main: [branchTargets] };
        }
      }

      // Deduplicate existing Supabase chunks by Filename + namespace before inserting
      if (connMap.vector_db?.provider === 'supabase' && connMap.vector_db?.n8n_credential_id && patchedNodes.some((n) => n.name === 'Loop Over Items') && patchedNodes.some((n) => n.name === 'Pinecone Vector Store3')) {
        const tableVal = String(connMap.vector_db.target_resource || 'documents').trim() || 'documents';
        const nsVal = tenant.pinecone_namespace || 'default_namespace';
        const delName = 'Delete Existing Chunks';
        const restoreName = 'Restore File Binary';
        if (!patchedNodes.some((n) => n.name === delName)) {
          patchedNodes.push({
            id: 'del-existing-chunks-supa',
            name: delName,
            type: 'n8n-nodes-base.supabase',
            typeVersion: 1,
            position: [-2896, 624],
            alwaysOutputData: true,
            onError: 'continueRegularOutput',
            credentials: {
              supabaseApi: { id: connMap.vector_db.n8n_credential_id, name: connMap.vector_db.credential_name },
            },
            parameters: {
              operation: 'delete',
              tableId: tableVal,
              filterType: 'string',
              filterString: `={{ 'metadata->>Filename=eq.' + encodeURIComponent($binary.data.fileName) + '&metadata->>namespace=eq.${nsVal}' }}`,
            },
          });
        }
        if (!patchedNodes.some((n) => n.name === restoreName)) {
          patchedNodes.push({
            id: 'code-restore-binary-supa',
            name: restoreName,
            type: 'n8n-nodes-base.code',
            typeVersion: 2,
            position: [-2800, 464],
            parameters: {
              mode: 'runOnceForEachItem',
              jsCode: "return $('Loop Over Items').item;",
            },
          });
        }
        patchedConnections['Loop Over Items'] = {
          main: [
            [],
            [{ node: delName, type: 'main', index: 0 }],
          ],
        };
        patchedConnections[delName] = {
          main: [[{ node: restoreName, type: 'main', index: 0 }]],
        };
        patchedConnections[restoreName] = {
          main: [[{ node: 'Pinecone Vector Store3', type: 'main', index: 0 }]],
        };

        // Incremental Smart Sync: Skip unchanged SharePoint files using lastModifiedDateTime
        if (patchedNodes.some((n) => n.name === 'Split Out') && patchedNodes.some((n) => n.name === 'Download file4')) {
          const checkName = 'Check File Modified';
          const ifChangedName = 'If File Changed';
          const restoreSplitName = 'Restore Split Item';
          if (!patchedNodes.some((n) => n.name === checkName)) {
            patchedNodes.push({
              id: 'check-file-modified-supa',
              name: checkName,
              type: 'n8n-nodes-base.supabase',
              typeVersion: 1,
              position: [-3790, 624],
              alwaysOutputData: true,
              onError: 'continueRegularOutput',
              credentials: {
                supabaseApi: { id: connMap.vector_db.n8n_credential_id, name: connMap.vector_db.credential_name },
              },
              parameters: {
                operation: 'getAll',
                tableId: tableVal,
                limit: 1,
                filterType: 'string',
                filterString: `={{ 'metadata->>Filename=eq.' + encodeURIComponent($json.name) + '&metadata->>namespace=eq.${nsVal}' }}`,
              },
            });
          }
          if (!patchedNodes.some((n) => n.name === ifChangedName)) {
            patchedNodes.push({
              id: 'if-file-changed-supa',
              name: ifChangedName,
              type: 'n8n-nodes-base.if',
              typeVersion: 2.3,
              position: [-3720, 624],
              parameters: {
                conditions: {
                  options: { caseSensitive: true, leftValue: '', typeValidation: 'loose', version: 3 },
                  conditions: [
                    {
                      id: 'cond-lastmod-diff',
                      leftValue: "={{ $json.metadata?.lastModifiedDateTime || '' }}",
                      rightValue: "={{ $('Split Out').item.json.lastModifiedDateTime || '' }}",
                      operator: { type: 'string', operation: 'notEquals' },
                    },
                  ],
                  combinator: 'and',
                },
              },
            });
          }
          if (!patchedNodes.some((n) => n.name === restoreSplitName)) {
            patchedNodes.push({
              id: 'restore-split-item-supa',
              name: restoreSplitName,
              type: 'n8n-nodes-base.code',
              typeVersion: 2,
              position: [-3660, 624],
              parameters: {
                mode: 'runOnceForEachItem',
                jsCode: "return $('Split Out').item;",
              },
            });
          }
          patchedConnections['Split Out'] = {
            main: [[{ node: checkName, type: 'main', index: 0 }]],
          };
          patchedConnections[checkName] = {
            main: [[{ node: ifChangedName, type: 'main', index: 0 }]],
          };
          patchedConnections[ifChangedName] = {
            main: [[{ node: restoreSplitName, type: 'main', index: 0 }], []],
          };
          patchedConnections[restoreSplitName] = {
            main: [[{ node: 'Download file4', type: 'main', index: 0 }]],
          };

          const loader2 = patchedNodes.find((n) => n.name === 'Default Data Loader2');
          if (loader2) {
            const prevOpts = loader2.parameters?.options || {};
            const metaVals = Array.isArray(prevOpts.metadata?.metadataValues)
              ? prevOpts.metadata.metadataValues.filter((m) => m && m.name && m.name !== 'lastModifiedDateTime')
              : [];
            loader2.parameters = {
              ...loader2.parameters,
              options: {
                ...prevOpts,
                metadata: {
                  ...(prevOpts.metadata || {}),
                  metadataValues: [
                    ...metaVals,
                    { name: 'lastModifiedDateTime', value: "={{ $('Split Out').item.json.lastModifiedDateTime || '' }}" },
                  ],
                },
              },
            };
          }
        }
      }
    }

    // Remove Reranker Cohere node & its ai_reranker connection if tenant does not use Cohere
    if (connMap.embedding?.provider !== 'cohere_embed') {
      const rerankerNames = new Set(patchedNodes.filter((n) => (n.type || '').includes('rerankerCohere')).map((n) => n.name));
      if (rerankerNames.size > 0) {
        patchedNodes = patchedNodes.filter((n) => !rerankerNames.has(n.name));
        for (const rName of rerankerNames) delete patchedConnections[rName];
      }
    }

    const created = await n8nRequest('/workflows', {
      method: 'POST',
      body: JSON.stringify({
        name: tenantWfName,
        nodes: patchedNodes,
        connections: patchedConnections,
        settings: wfData.settings || { executionOrder: 'v1' },
        ...(folderId ? { parentFolderId: folderId } : {}),
      }),
    });

    const newId = created?.id || created?.data?.id;
    const webhookNode = patchedNodes.find((n) => n.type === 'n8n-nodes-base.webhook' && n.parameters?.path);
    const webhookUrl = webhookNode ? `${getN8nBaseUrl()}/webhook/${webhookNode.parameters.path}` : null;
    let active = false;
    if (activate && newId) {
      try {
        await n8nRequest(`/workflows/${newId}/activate`, { method: 'POST' });
        active = true;
      } catch (e) {
        console.warn(`[n8n Activate Warning] ${tenantWfName}:`, e.message);
      }
    }

    const info = { key: templateKey, id: newId, name: tenantWfName, active, ...(webhookUrl ? { webhookUrl } : {}) };
    deployed.push(info);
    return info;
  };

  try {
    // 1. Deploy tenant-specific sub-workflows first so parent workflows can link to their IDs
    const vectorSearchInfo = await deployOne('vectorSearch', {}, false);
    const returnNotifyInfo = await deployOne('returnNotifyCustomer', {}, false);
    const duplicateTicketInfo = await deployOne('duplicateTicketCheck', {}, false);
    const notifyCustomerInfo = await deployOne('notifyCustomer', {
      returnNotifyCustomerWorkflowId: returnNotifyInfo.id,
      returnNotifyCustomerWorkflowName: returnNotifyInfo.name,
      duplicateTicketCheckWorkflowId: duplicateTicketInfo.id,
      duplicateTicketCheckWorkflowName: duplicateTicketInfo.name,
    }, false);

    // 2. Deploy Ingestion pipeline
    await deployOne('ingestion', {}, true);

    // 3. Deploy Channel HR Agent (Slack and/or Teams based on configured channel(s))
    const hasSlackChannel = Boolean(connMap._channelByProvider.slack);
    const hasTeamsChannel = Boolean(connMap._channelByProvider.teams) || !hasSlackChannel;

    if (hasSlackChannel) {
      await deployOne('slackAgent', {
        vectorSearchWorkflowId: vectorSearchInfo.id,
        vectorSearchWorkflowName: vectorSearchInfo.name,
        notifyCustomerWorkflowId: notifyCustomerInfo.id,
        notifyCustomerWorkflowName: notifyCustomerInfo.name,
      }, true);
    }
    if (hasTeamsChannel) {
      await deployOne('teamsAgent', {
        vectorSearchWorkflowId: vectorSearchInfo.id,
        vectorSearchWorkflowName: vectorSearchInfo.name,
        notifyCustomerWorkflowId: notifyCustomerInfo.id,
        notifyCustomerWorkflowName: notifyCustomerInfo.name,
      }, true);
    }

    // 4. Deploy Alerts & Jira Status Sync workflows
    await deployOne('alerts', {}, true);
    await deployOne('jiraStatusSync', {}, Boolean(connMap.itsm?.n8n_credential_id));

    return {
      folderId,
      folderName: buildTenantResourceName(tenant.company_name, 'HR_Agent'),
      workflows: deployed,
    };
  } catch (deployErr) {
    // Atomic rollback: delete any workflows already created during this failed deployment run
    for (const wf of deployed) {
      if (wf?.id) {
        await n8nRequest(`/workflows/${wf.id}`, { method: 'DELETE' }).catch(() => {});
      }
    }
    throw deployErr;
  }
}

export function extractGoogleDriveFolderId(raw = '') {
  const trimmed = raw.trim();
  const match = trimmed.match(/\/folders\/([a-zA-Z0-9_-]+)/);
  return match ? match[1] : trimmed;
}

export function buildGoogleOAuthUrl({ clientId, redirectUri, state }) {
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'https://www.googleapis.com/auth/drive.readonly',
    access_type: 'offline',
    prompt: 'consent',
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

export async function exchangeAndVerifyGoogleOAuth({ code, clientId, clientSecret, redirectUri, folderId }) {
  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
    }),
  });
  const tokenData = await tokenRes.json().catch(() => ({}));
  if (!tokenRes.ok || !tokenData.access_token) {
    throw new Error(tokenData.error_description || tokenData.error || 'Failed to exchange Google authorization code.');
  }

  // Live-test Google Drive access against the provided Folder ID
  const cleanFolderId = extractGoogleDriveFolderId(folderId || '');
  let folderName = cleanFolderId;
  if (cleanFolderId) {
    const driveRes = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(cleanFolderId)}?fields=id,name&supportsAllDrives=true`,
      { headers: { Authorization: `Bearer ${tokenData.access_token}` } }
    );
    if (!driveRes.ok) {
      const errBody = await driveRes.json().catch(() => ({}));
      throw new Error(errBody?.error?.message || `Google Drive folder check failed (HTTP ${driveRes.status}).`);
    }
    const driveMeta = await driveRes.json().catch(() => ({}));
    if (driveMeta?.name) folderName = `${driveMeta.name} (${cleanFolderId})`;
  }

  return { tokenData, cleanFolderId, folderName };
}

export function renderOAuthPopupResultHtml({
  success,
  message,
  connector = null,
  eventType = 'TGH_GOOGLE_OAUTH_DONE',
  title = 'Google Drive Authorization',
  successTitle = '✓ Google Drive Connected',
}) {
  const safePayload = JSON.stringify({
    type: eventType,
    success: Boolean(success),
    message: String(message || ''),
    connector,
  });
  return `<!DOCTYPE html><html><head><title>${title}</title></head><body style="font-family:system-ui,sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;background:#0f172a;color:#f8fafc;">
  <div style="text-align:center;max-width:420px;padding:24px;border:1px solid #1e293b;border-radius:16px;background:#111827;">
    <h3 style="margin:0 0 8px;">${success ? successTitle : '✕ Authorization Failed'}</h3>
    <p style="font-size:13px;color:#94a3b8;margin:0 0 16px;">${String(message || '').replace(/</g, '&lt;')}</p>
    <button onclick="window.close()" style="padding:8px 16px;border-radius:8px;border:0;background:#4f46e5;color:#fff;font-weight:600;cursor:pointer;">Close Window</button>
  </div>
  <script>
    try {
      if (window.opener) {
        window.opener.postMessage(${safePayload}, '*');
      }
    } catch (e) {}
    setTimeout(function() { window.close(); }, ${success ? 900 : 3500});
  </script></body></html>`;
}

export function buildMicrosoftOAuthUrl({ clientId, tenantId = 'common', redirectUri, state, scopes, subdomain = '', provider = 'sharepoint' }) {
  const cleanTenant = String(tenantId || 'common').trim() || 'common';
  const cleanSubdomain = String(subdomain || '').trim().replace(/^https?:\/\//i, '').split('.')[0].trim();
  const defaultScope = provider === 'teams'
    ? 'openid offline_access User.Read Chat.ReadWrite'
    : cleanSubdomain
    ? `openid offline_access https://${cleanSubdomain}.sharepoint.com/.default`
    : 'openid offline_access';
  const rawScope = String(scopes || '').trim();
  const scopeStr = rawScope ? rawScope.replace(/\{subdomain\}/gi, cleanSubdomain || 'sharepoint') : defaultScope;
  const params = new URLSearchParams({
    client_id: clientId,
    response_type: 'code',
    redirect_uri: redirectUri,
    response_mode: 'query',
    scope: scopeStr,
    prompt: 'select_account',
    state,
  });
  return `https://login.microsoftonline.com/${encodeURIComponent(cleanTenant)}/oauth2/v2.0/authorize?${params.toString()}`;
}

export async function exchangeAndVerifyMicrosoftOAuth({
  code,
  clientId,
  clientSecret,
  tenantId = 'common',
  redirectUri,
  subdomain,
  folderId,
  scopes,
  provider = 'sharepoint',
}) {
  const cleanTenant = String(tenantId || 'common').trim() || 'common';
  const cleanSubdomain = String(subdomain || '').trim().replace(/^https?:\/\//i, '').split('.')[0].trim();
  const defaultScope = provider === 'teams'
    ? 'openid offline_access User.Read Chat.ReadWrite'
    : cleanSubdomain
    ? `openid offline_access https://${cleanSubdomain}.sharepoint.com/.default`
    : 'openid offline_access';
  const rawScope = String(scopes || '').trim();
  const scopeStr = rawScope ? rawScope.replace(/\{subdomain\}/gi, cleanSubdomain || 'sharepoint') : defaultScope;

  const tokenRes = await fetch(`https://login.microsoftonline.com/${encodeURIComponent(cleanTenant)}/oauth2/v2.0/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      code,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
      scope: scopeStr,
    }),
  });
  const tokenData = await tokenRes.json().catch(() => ({}));
  if (!tokenRes.ok || !tokenData.access_token) {
    throw new Error(tokenData.error_description || tokenData.error || 'Failed to exchange Microsoft authorization code.');
  }

  if (provider === 'teams') {
    let accountLabel = 'Microsoft Teams';
    const meRes = await fetch('https://graph.microsoft.com/v1.0/me', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    if (meRes.ok) {
      const me = await meRes.json().catch(() => ({}));
      accountLabel = me?.displayName || me?.userPrincipalName || me?.mail || 'Microsoft Teams';
    }
    return { tokenData, cleanFolderId: '', cleanSubdomain: '', siteName: accountLabel };
  }

  const cleanFolderId = String(folderId || 'root').trim() || 'root';
  let siteName = cleanSubdomain ? `${cleanSubdomain}.sharepoint.com (${cleanFolderId})` : cleanFolderId;

  if (cleanSubdomain) {
    const graphRes = await fetch(
      `https://graph.microsoft.com/v1.0/sites/${encodeURIComponent(cleanSubdomain)}.sharepoint.com`,
      { headers: { Authorization: `Bearer ${tokenData.access_token}` } }
    );
    if (graphRes.ok) {
      const siteMeta = await graphRes.json().catch(() => ({}));
      if (siteMeta?.displayName) siteName = `${siteMeta.displayName} (${cleanFolderId})`;
    }
  }

  return { tokenData, cleanFolderId, cleanSubdomain, siteName };
}

export async function browseSlackChannels(connector) {
  if (!connector) {
    throw new Error('Slack connector record not found.');
  }
  if (!isN8nApiConfigured() || !connector.n8n_credential_id) {
    throw new Error('Slack connector does not have an active n8n credential yet.');
  }

  const credType = resolveN8nCredentialType('slack', connector.auth_mode || 'bot_token');
  const webhookPath = 'tgh-slack-channel-browser';
  const wfName = 'SWF_Slack_Channel_Browser';

  const listRes = await n8nRequest('/workflows?limit=100', { method: 'GET' });
  const workflows = listRes?.data || listRes || [];
  const existing = Array.isArray(workflows) ? workflows.find((w) => w.name === wfName) : null;

  const wfPayload = {
    name: wfName,
    nodes: [
      {
        id: 'sl_wh_trigger',
        name: 'Webhook',
        type: 'n8n-nodes-base.webhook',
        typeVersion: 2.1,
        position: [0, 0],
        webhookId: 'tgh-slack-channel-browser-wh',
        parameters: {
          httpMethod: 'POST',
          path: webhookPath,
          responseMode: 'responseNode',
          options: { allowedOrigins: '*' },
        },
      },
      {
        id: 'sl_list_channels',
        name: 'List Slack Channels',
        type: 'n8n-nodes-base.httpRequest',
        typeVersion: 4.2,
        position: [260, 0],
        alwaysOutputData: true,
        credentials: {
          [credType]: { id: connector.n8n_credential_id, name: connector.credential_name },
        },
        parameters: {
          method: 'GET',
          url: 'https://slack.com/api/conversations.list?types=public_channel,private_channel&exclude_archived=true&limit=200',
          authentication: 'predefinedCredentialType',
          nodeCredentialType: credType,
          options: {},
        },
      },
      {
        id: 'sl_wh_respond',
        name: 'Respond to Webhook',
        type: 'n8n-nodes-base.respondToWebhook',
        typeVersion: 1.5,
        position: [520, 0],
        parameters: {
          respondWith: 'allIncomingItems',
          options: {
            responseHeaders: {
              entries: [{ name: 'Content-Type', value: 'application/json' }],
            },
          },
        },
      },
    ],
    connections: {
      Webhook: { main: [[{ node: 'List Slack Channels', type: 'main', index: 0 }]] },
      'List Slack Channels': { main: [[{ node: 'Respond to Webhook', type: 'main', index: 0 }]] },
    },
    settings: { executionOrder: 'v1', availableInMCP: true },
  };

  let wfId = existing?.id || null;
  if (wfId) {
    await n8nRequest(`/workflows/${wfId}`, { method: 'PUT', body: JSON.stringify(wfPayload) });
  } else {
    const created = await n8nRequest('/workflows', { method: 'POST', body: JSON.stringify(wfPayload) });
    wfId = created?.id || created?.data?.id;
  }

  if (wfId) {
    await n8nRequest(`/workflows/${wfId}/activate`, { method: 'POST' }).catch(() => {});
  }

  const hookUrl = `${getN8nBaseUrl()}/webhook/${webhookPath}`;
  let hookRes = await fetch(hookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  });
  if (hookRes.status === 404) {
    await new Promise((r) => setTimeout(r, 900));
    hookRes = await fetch(hookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
  }

  if (!hookRes.ok) {
    const errTxt = await hookRes.text().catch(() => '');
    throw new Error(errTxt || `Slack channel browser webhook failed (${hookRes.status})`);
  }

  const rawText = await hookRes.text().catch(() => '');
  if (!rawText.trim()) return [];
  const parsed = JSON.parse(rawText);
  const firstObj = Array.isArray(parsed) ? parsed[0] : parsed;
  if (firstObj && firstObj.ok === false) {
    throw new Error(`Slack API error: ${firstObj.error || 'missing_scope (ensure channels:read & groups:read are added to your Slack Bot)'}`);
  }
  const channels = Array.isArray(firstObj?.channels) ? firstObj.channels : [];
  return channels.map((ch) => ({
    id: ch.id,
    name: ch.name,
    is_private: Boolean(ch.is_private),
  }));
}

export { isN8nApiConfigured };

/**
 * Mints a short-lived Google OAuth2 access token from a Service Account email + privateKey.
 */
async function getGoogleServiceAccountToken(email, privateKey) {
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url');
  const claim = Buffer.from(JSON.stringify({
    iss: email,
    scope: 'https://www.googleapis.com/auth/drive.readonly',
    aud: 'https://oauth2.googleapis.com/token',
    exp: now + 3600,
    iat: now,
  })).toString('base64url');

  const unsigned = `${header}.${claim}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(unsigned);
  const signature = signer.sign(privateKey.replace(/\\n/g, '\n'), 'base64url');

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${unsigned}.${signature}`,
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    throw new Error(data.error_description || data.error || 'Failed to obtain Google Service Account access token.');
  }
  return data.access_token;
}

/**
 * Lists files/folders inside n8n using a lightweight utility webhook (`SWF_DataSource_Browser`)
 * bound to the tenant's already-authorized n8n credential (so no re-authorization is needed).
 */
async function browseViaN8nUtilityWorkflow(connector, folderId = '') {
  const credType = resolveN8nCredentialType(connector.provider, connector.auth_mode);
  const webhookPath = 'tgh-datasource-browser';
  const wfName = 'SWF_DataSource_Browser';

  const listRes = await n8nRequest('/workflows?limit=100', { method: 'GET' });
  const workflows = listRes?.data || listRes || [];
  const existing = Array.isArray(workflows) ? workflows.find((w) => w.name === wfName) : null;

  const isDrive = connector.provider === 'google_drive';
  const spSubdomainMatch = String(connector.config_summary || connector.subdomain || '').match(/([a-zA-Z0-9-]+)\.sharepoint\.com/i);
  const spSubdomain = (connector.subdomain || (spSubdomainMatch ? spSubdomainMatch[1] : '') || 'sharepoint').trim();

  const driveUrlExpr =
    "={{ $json.body.folderId ? 'https://www.googleapis.com/drive/v3/files?q=' + encodeURIComponent(\"'\" + $json.body.folderId + \"' in parents and trashed = false\") + '&fields=files(id,name,mimeType,size,modifiedTime,webViewLink)&orderBy=folder,name&pageSize=100&supportsAllDrives=true&includeItemsFromAllDrives=true' : 'https://www.googleapis.com/drive/v3/files?q=' + encodeURIComponent('trashed = false') + '&fields=files(id,name,mimeType,size,modifiedTime,webViewLink)&orderBy=folder,name&pageSize=100&supportsAllDrives=true&includeItemsFromAllDrives=true' }}";
  const spUrlExpr =
    `={{ $json.body.folderId ? 'https://${spSubdomain}.sharepoint.com/_api/v2.0/drive/items/' + encodeURIComponent($json.body.folderId) + '/children' : 'https://${spSubdomain}.sharepoint.com/_api/v2.0/drive/root/children' }}`;

  const browserNode = {
    id: 'list_source_node',
    name: isDrive ? 'List Drive Items' : 'List SharePoint Items',
    type: 'n8n-nodes-base.httpRequest',
    typeVersion: 4.2,
    position: [260, 0],
    alwaysOutputData: true,
    credentials: {
      [credType]: { id: connector.n8n_credential_id, name: connector.credential_name },
    },
    parameters: {
      method: 'GET',
      url: isDrive ? driveUrlExpr : spUrlExpr,
      authentication: 'predefinedCredentialType',
      nodeCredentialType: credType,
      options: {},
    },
  };

  const wfPayload = {
    name: wfName,
    nodes: [
      {
        id: 'wh_trigger',
        name: 'Webhook',
        type: 'n8n-nodes-base.webhook',
        typeVersion: 2.1,
        position: [0, 0],
        webhookId: 'tgh-datasource-browser-wh',
        parameters: {
          httpMethod: 'POST',
          path: webhookPath,
          responseMode: 'responseNode',
          options: { allowedOrigins: '*' },
        },
      },
      browserNode,
      {
        id: 'wh_respond',
        name: 'Respond to Webhook',
        type: 'n8n-nodes-base.respondToWebhook',
        typeVersion: 1.5,
        position: [520, 0],
        parameters: {
          respondWith: 'allIncomingItems',
          options: {
            responseHeaders: {
              entries: [{ name: 'Content-Type', value: 'application/json' }],
            },
          },
        },
      },
    ],
    connections: {
      Webhook: { main: [[{ node: browserNode.name, type: 'main', index: 0 }]] },
      [browserNode.name]: { main: [[{ node: 'Respond to Webhook', type: 'main', index: 0 }]] },
    },
    settings: { executionOrder: 'v1', availableInMCP: true },
  };

  let wfId = existing?.id || null;
  if (wfId) {
    await n8nRequest(`/workflows/${wfId}`, { method: 'PUT', body: JSON.stringify(wfPayload) });
  } else {
    const created = await n8nRequest('/workflows', { method: 'POST', body: JSON.stringify(wfPayload) });
    wfId = created?.id || created?.data?.id;
  }

  if (wfId) {
    await n8nRequest(`/workflows/${wfId}/activate`, { method: 'POST' }).catch(() => {});
  }

  const hookUrl = `${getN8nBaseUrl()}/webhook/${webhookPath}`;
  let hookRes = await fetch(hookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ folderId: folderId || '' }),
  });

  // Allow n8n router a moment to register freshly activated/updated webhook
  if (hookRes.status === 404) {
    await new Promise((r) => setTimeout(r, 900));
    hookRes = await fetch(hookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ folderId: folderId || '' }),
    });
  }

  if (!hookRes.ok) {
    const errTxt = await hookRes.text().catch(() => '');
    throw new Error(errTxt || `n8n Drive browser webhook failed (${hookRes.status})`);
  }

  const rawText = await hookRes.text().catch(() => '');
  if (!rawText.trim()) return [];
  const parsed = JSON.parse(rawText);
  const firstObj = Array.isArray(parsed) ? parsed[0] : parsed;
  const arr = Array.isArray(firstObj?.files)
    ? firstObj.files
    : Array.isArray(firstObj?.value)
    ? firstObj.value
    : Array.isArray(parsed)
    ? parsed
    : [parsed];
  return arr
    .filter((f) => f && f.id && f.name)
    .map((f) => ({
      id: f.id,
      name: f.name,
      mimeType: f.mimeType || f.file?.mimeType || (f.folder ? 'application/vnd.microsoft.folder' : 'application/octet-stream'),
      isFolder: f.mimeType === 'application/vnd.google-apps.folder' || Boolean(f.folder),
      size: f.size ? Number(f.size) : null,
      modifiedTime: f.modifiedTime || f.lastModifiedDateTime || null,
      webViewLink: f.webViewLink || f.webUrl || null,
    }));
}

/**
 * Fetches live folders and files from a connected Data Source (Google Drive / SharePoint)
 * using the tenant's stored n8n credential.
 */
export async function browseConnectorFiles(connector, folderIdOverride = '') {
  if (!connector) {
    throw new Error('Connector record not found.');
  }
  if (!isN8nApiConfigured() || !connector.n8n_credential_id) {
    throw new Error('This connector does not have an active n8n credential yet. Please save/reconnect it first.');
  }

  // Fetch credential data from n8n (note: n8n Public API redacts `data` for security)
  const credRes = await n8nRequest(`/credentials/${connector.n8n_credential_id}?includeData=true`, { method: 'GET' }).catch(() => ({}));
  const credData = credRes?.data || credRes?.credential?.data || {};

  if (connector.provider === 'google_drive') {
    let accessToken = credData?.oauthTokenData?.access_token || '';
    if (connector.auth_mode === 'service_account' && credData.email && credData.privateKey) {
      accessToken = await getGoogleServiceAccountToken(credData.email, credData.privateKey);
    } else if (credData.oauthTokenData?.refresh_token && credData.clientId && credData.clientSecret) {
      const tokRes = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: credData.clientId,
          client_secret: credData.clientSecret,
          refresh_token: credData.oauthTokenData.refresh_token,
          grant_type: 'refresh_token',
        }),
      });
      const tokData = await tokRes.json().catch(() => ({}));
      if (tokData.access_token) accessToken = tokData.access_token;
    }

    const rootFolderId = extractGoogleDriveFolderId(connector.target_resource || '') || 'root';
    const currentFolderId = folderIdOverride ? extractGoogleDriveFolderId(folderIdOverride) : rootFolderId;

    // Fallback to n8n utility workflow when n8n API redacts credential tokens
    if (!accessToken) {
      let items = await browseViaN8nUtilityWorkflow(connector, currentFolderId === 'root' ? '' : currentFolderId);
      // If initial target_resource was a file ID (0 children), list all accessible Drive files/folders
      if (items.length === 0 && !folderIdOverride && currentFolderId !== 'root') {
        items = await browseViaN8nUtilityWorkflow(connector, '');
      }
      return {
        provider: connector.provider,
        currentFolderId,
        rootFolderId,
        items,
      };
    }

    const q = `'${currentFolderId}' in parents and trashed = false`;
    const url = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id,name,mimeType,size,modifiedTime,webViewLink)&orderBy=folder,name&pageSize=100&supportsAllDrives=true&includeItemsFromAllDrives=true`;
    const listRes = await fetch(url, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const listData = await listRes.json().catch(() => ({}));
    if (!listRes.ok) {
      throw new Error(listData?.error?.message || `Google Drive API error (${listRes.status})`);
    }

    const items = (listData.files || []).map((f) => ({
      id: f.id,
      name: f.name,
      mimeType: f.mimeType,
      isFolder: f.mimeType === 'application/vnd.google-apps.folder',
      size: f.size ? Number(f.size) : null,
      modifiedTime: f.modifiedTime || null,
      webViewLink: f.webViewLink || null,
    }));

    return {
      provider: connector.provider,
      currentFolderId,
      rootFolderId,
      items,
    };
  }

  if (connector.provider === 'sharepoint') {
    let accessToken = credData?.oauthTokenData?.access_token || '';
    if (credData.tenantId && credData.clientId && credData.clientSecret) {
      const tokRes = await fetch(`https://login.microsoftonline.com/${encodeURIComponent(credData.tenantId)}/oauth2/v2.0/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: credData.clientId,
          client_secret: credData.clientSecret,
          scope: 'https://graph.microsoft.com/.default',
          grant_type: 'client_credentials',
        }),
      });
      const tokData = await tokRes.json().catch(() => ({}));
      if (tokData.access_token) accessToken = tokData.access_token;
    }

    const rootFolderId = String(connector.target_resource || 'root').trim() || 'root';
    const currentFolderId = folderIdOverride || rootFolderId;

    if (!accessToken) {
      const items = await browseViaN8nUtilityWorkflow(connector, currentFolderId === 'root' ? '' : currentFolderId);
      return {
        provider: connector.provider,
        currentFolderId,
        rootFolderId,
        items,
      };
    }

    const endpoint = currentFolderId === 'root'
      ? 'https://graph.microsoft.com/v1.0/sites/root/drive/root/children'
      : `https://graph.microsoft.com/v1.0/sites/root/drive/items/${encodeURIComponent(currentFolderId)}/children`;

    const listRes = await fetch(endpoint, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const listData = await listRes.json().catch(() => ({}));
    if (!listRes.ok) {
      throw new Error(listData?.error?.message || `SharePoint Graph API error (${listRes.status})`);
    }

    const items = (listData.value || []).map((f) => ({
      id: f.id,
      name: f.name,
      mimeType: f.file?.mimeType || (f.folder ? 'application/vnd.microsoft.folder' : 'application/octet-stream'),
      isFolder: Boolean(f.folder),
      size: f.size ? Number(f.size) : null,
      modifiedTime: f.lastModifiedDateTime || null,
      webViewLink: f.webUrl || null,
    }));

    return {
      provider: connector.provider,
      currentFolderId,
      rootFolderId,
      items,
    };
  }

  throw new Error(`Live folder/file browsing is currently supported for Google Drive and Microsoft SharePoint.`);
}

/**
 * Binds user-selected files from the File Picker to the tenant's n8n Ingestion workflow
 * (`<CompanyName>_MWF_RAG-Ingestion`) so only those selected files are indexed into Pinecone.
 */
export async function syncSelectedFilesToPinecone(tenant, connector, selectedFiles = []) {
  if (!Array.isArray(selectedFiles) || selectedFiles.length === 0) {
    throw new Error('Please select at least one file or folder to sync.');
  }

  const fileNames = selectedFiles.map((f) => f.name).filter(Boolean);
  const firstFile = selectedFiles[0];

  if (!isN8nApiConfigured()) {
    return {
      mode: 'local_saved',
      syncedCount: selectedFiles.length,
      fileNames,
      message: `Selected ${selectedFiles.length} file(s) saved locally (n8n API not configured).`,
    };
  }

  // Locate the tenant's ingestion workflow in n8n
  const ingestionWfName = buildTenantResourceName(tenant.company_name, 'MWF_RAG-Ingestion');
  const wfListRes = await n8nRequest('/workflows?limit=100', { method: 'GET' });
  const workflows = wfListRes?.data || wfListRes || [];
  const ingestionWf = Array.isArray(workflows)
    ? workflows.find((w) => w.name === ingestionWfName || (tenant.n8n_folder_id && w.parentFolderId === tenant.n8n_folder_id && w.name.includes('Ingestion')))
    : null;

  if (!ingestionWf) {
    return {
      mode: 'pending_deploy',
      syncedCount: selectedFiles.length,
      fileNames,
      message: `Saved ${selectedFiles.length} selected file(s). Click "Deploy AI Workspace" when ready to provision ${ingestionWfName} in n8n.`,
    };
  }

  const wfDetails = await n8nRequest(`/workflows/${ingestionWf.id}`, { method: 'GET' });
  const wfData = wfDetails?.data || wfDetails;
  let webhookPath = null;

  const patchedNodes = (wfData.nodes || []).map((node) => {
    const nextNode = { ...node };
    if (nextNode.type === 'n8n-nodes-base.webhook' && nextNode.parameters?.path) {
      webhookPath = nextNode.parameters.path;
    }

    // Update Google Drive Download node ONLY when syncing Google Drive
    if (connector.provider === 'google_drive' && nextNode.type === 'n8n-nodes-base.googleDrive' && nextNode.parameters?.operation === 'download' && firstFile?.id) {
      nextNode.parameters = {
        ...nextNode.parameters,
        fileId: {
          __rl: true,
          value: firstFile.id,
          mode: 'id',
          cachedResultName: firstFile.name,
        },
      };
    }

    // Update SharePoint Parent Folder & Fetching URL when syncing SharePoint
    if (connector.provider === 'sharepoint') {
      const spParentFolder = firstFile?.parentFolderId || connector.target_resource || 'root';
      if (nextNode.type === 'n8n-nodes-base.microsoftSharePoint') {
        nextNode.parameters = {
          ...nextNode.parameters,
          folder: { __rl: true, mode: 'id', value: spParentFolder },
        };
      }
      if (nextNode.type === 'n8n-nodes-base.httpRequest' && nextNode.name === 'Fetching File Data from Folder ID') {
        const spSubMatch = String(connector.config_summary || connector.subdomain || '').match(/([a-zA-Z0-9-]+)\.sharepoint\.com/i);
        const spSubdomain = (connector.subdomain || (spSubMatch ? spSubMatch[1] : '') || 'sharepoint').trim();
        nextNode.parameters = {
          ...nextNode.parameters,
          url: spParentFolder === 'root'
            ? `https://${spSubdomain}.sharepoint.com/_api/v2.0/drive/root/children`
            : `https://${spSubdomain}.sharepoint.com/_api/v2.0/drive/items/${encodeURIComponent(spParentFolder)}/children`,
        };
      }
    }

    // Update `If2` filename filter node ONLY when syncing SharePoint
    if (connector.provider === 'sharepoint' && nextNode.type === 'n8n-nodes-base.if' && nextNode.name === 'If2') {
      const specificFileNames = selectedFiles.filter((f) => !f.isFolder).map((f) => f.name).filter(Boolean);
      nextNode.parameters = {
        ...nextNode.parameters,
        conditions: {
          options: { caseSensitive: false, leftValue: '', typeValidation: 'strict', version: 3 },
          combinator: 'or',
          conditions: specificFileNames.length > 0
            ? specificFileNames.map((fname, idx) => ({
                id: `sel_${idx}_${Date.now()}`,
                leftValue: '={{ $binary.data.fileName }}',
                rightValue: fname,
                operator: { type: 'string', operation: 'equals', name: 'filter.operator.equals' },
              }))
            : [{
                id: `sel_all_${Date.now()}`,
                leftValue: '={{ $binary.data.fileName }}',
                rightValue: '',
                operator: { type: 'string', operation: 'notEmpty', singleValue: true },
              }],
        },
      };
    }

    return nextNode;
  });

  await n8nRequest(`/workflows/${ingestionWf.id}`, {
    method: 'PUT',
    body: JSON.stringify({
      name: wfData.name,
      nodes: patchedNodes,
      connections: wfData.connections || {},
      settings: wfData.settings || { executionOrder: 'v1' },
    }),
  });

  // If the ingestion workflow has a webhook trigger, invoke it immediately
  let triggered = false;
  if (webhookPath) {
    try {
      const hookUrl = `${getN8nBaseUrl()}/webhook/${webhookPath}`;
      const trigRes = await fetch(hookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tenant_name: tenant.company_name,
          pinecone_namespace: tenant.pinecone_namespace,
          provider: connector.provider,
          files: selectedFiles,
        }),
      });
      triggered = trigRes.ok;
    } catch {}
  }

  return {
    mode: triggered ? 'n8n_triggered' : 'n8n_patched',
    workflowId: ingestionWf.id,
    workflowName: ingestionWf.name,
    syncedCount: selectedFiles.length,
    fileNames,
    message: triggered
      ? `Triggered ${ingestionWf.name} to index ${selectedFiles.length} selected file(s) into Pinecone!`
      : `Bound ${selectedFiles.length} selected file(s) to ${ingestionWf.name} in n8n for Pinecone ingestion!`,
  };
}

/**
 * In-App "Test HR Companion" Sandbox Runner:
 * Invokes the tenant's deployed SWF_RAG_VectorSearch workflow via a lightweight n8n proxy webhook
 * so HR Admins can test policy answers directly inside the dashboard before employees ask in Teams/Slack.
 */
export async function runTenantSandboxQuery(tenant, question, userName = '', userEmail = '') {
  if (!isN8nApiConfigured()) {
    throw new Error('N8N_API_KEY is not configured in server .env.');
  }
  const cleanQuestion = String(question || '').trim();
  if (!cleanQuestion) {
    throw new Error('Please enter a test question.');
  }

  let vectorSearchId =
    (Array.isArray(tenant?.deployed_workflows)
      ? tenant.deployed_workflows.find((w) => w.key === 'vectorSearch')?.id
      : null) || null;

  if (!vectorSearchId && tenant?.n8n_folder_id) {
    const projectId = getN8nProjectId();
    const listRes = await n8nRequest(`/workflows?projectId=${encodeURIComponent(projectId)}&limit=200`, { method: 'GET' });
    const allWfs = listRes?.data || listRes || [];
    const matched = allWfs.find(
      (w) => w.parentFolderId === tenant.n8n_folder_id && String(w.name || '').includes('RAG_VectorSearch')
    );
    if (matched?.id) vectorSearchId = matched.id;
  }

  if (!vectorSearchId && Number(tenant?.id || 1) === 1) {
    vectorSearchId = 'lH0zvCgoFjbiDhdB';
  }

  if (!vectorSearchId) {
    throw new Error('No deployed RAG VectorSearch workflow found for this workspace. Please click Deploy AI Workspace first.');
  }

  const tenantSlug = String(tenant?.tenant_key || tenant?.company_name || 'tenant')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'tenant';
  const webhookPath = `tgh-sandbox-${tenantSlug}`;
  const proxyName = `SWF_Sandbox_Proxy_${tenantSlug}`;
  const projectId = getN8nProjectId();

  const existingList = await n8nRequest(`/workflows?projectId=${encodeURIComponent(projectId)}&limit=200`, { method: 'GET' });
  const existingWf = (existingList?.data || existingList || []).find((w) => w.name === proxyName);

  const proxyPayload = {
    name: proxyName,
    nodes: [
      {
        id: 'sandbox-wh',
        name: 'Webhook',
        type: 'n8n-nodes-base.webhook',
        typeVersion: 2.1,
        position: [0, 0],
        webhookId: `sandbox-wh-${tenantSlug}`,
        parameters: {
          httpMethod: 'POST',
          path: webhookPath,
          responseMode: 'responseNode',
          options: {},
        },
      },
      {
        id: 'sandbox-audit-insert',
        name: 'Insert Audit Log',
        type: 'n8n-nodes-base.dataTable',
        typeVersion: 1.1,
        position: [220, 0],
        parameters: {
          dataTableId: {
            __rl: true,
            value: '0Xa3cI3xvJp6UKV4',
            mode: 'list',
            cachedResultName: 'HR_AGENT_AUDIT_LOG',
          },
          columns: {
            mappingMode: 'defineBelow',
            value: {
              NAME: "={{ $json.body.user_name || 'HR Sandbox' }}",
              QUESTION: '={{ $json.body.question }}',
              MESSAGE_ID: "={{ 'sandbox-' + $execution.id }}",
              ExecutionID: '={{ $execution.id }}',
              Tenant_ID: `={{ $json.body.tenant_id || '${String(tenant?.company_name || '').replace(/'/g, "\\'")}' }}`,
            },
            matchingColumns: [],
            schema: [
              { id: 'NAME', displayName: 'NAME', required: false, defaultMatch: false, display: true, type: 'string', readOnly: false, removed: false },
              { id: 'QUESTION', displayName: 'QUESTION', required: false, defaultMatch: false, display: true, type: 'string', readOnly: false, removed: false },
              { id: 'MESSAGE_ID', displayName: 'MESSAGE_ID', required: false, defaultMatch: false, display: true, type: 'string', readOnly: false, removed: false },
              { id: 'ExecutionID', displayName: 'ExecutionID', required: false, defaultMatch: false, display: true, type: 'string', readOnly: false, removed: false },
              { id: 'Tenant_ID', displayName: 'Tenant_ID', required: false, defaultMatch: false, display: true, type: 'string', readOnly: false, removed: false },
            ],
            attemptToConvertTypes: false,
            convertFieldsToString: false,
          },
          options: { optimizeBulk: true },
        },
      },
      {
        id: 'sandbox-exec',
        name: 'Execute VectorSearch',
        type: 'n8n-nodes-base.executeWorkflow',
        typeVersion: 1.2,
        position: [440, 0],
        parameters: {
          workflowId: { __rl: true, value: vectorSearchId, mode: 'id' },
          workflowInputs: {
            mappingMode: 'defineBelow',
            value: {
              body_content: "={{ $('Webhook').item.json.body.question }}",
            },
          },
        },
      },
      {
        id: 'sandbox-audit-update',
        name: 'Update Audit Log',
        type: 'n8n-nodes-base.dataTable',
        typeVersion: 1.1,
        position: [660, 0],
        parameters: {
          operation: 'update',
          dataTableId: {
            __rl: true,
            value: '0Xa3cI3xvJp6UKV4',
            mode: 'list',
            cachedResultName: 'HR_AGENT_AUDIT_LOG',
          },
          filters: {
            conditions: [
              {
                keyName: 'MESSAGE_ID',
                condition: 'eq',
                keyValue: "={{ 'sandbox-' + $execution.id }}",
              },
            ],
          },
          columns: {
            mappingMode: 'defineBelow',
            value: {
              RESPONSE: "={{ $('Execute VectorSearch').item.json.teamsHtml || $('Execute VectorSearch').item.json.output || $('Execute VectorSearch').item.json.response || '' }}",
              PROMPT_TOKENS: "={{ String($('Execute VectorSearch').item.json.promptTokens ?? 0) }}",
              COMPLETION_TOKENS: "={{ String($('Execute VectorSearch').item.json.completionTokens ?? 0) }}",
              TOTAL_TOKENS: "={{ String($('Execute VectorSearch').item.json.totalTokens ?? 0) }}",
            },
            matchingColumns: [],
            schema: [
              { id: 'RESPONSE', displayName: 'RESPONSE', required: false, defaultMatch: false, display: true, type: 'string', readOnly: false, removed: false },
              { id: 'PROMPT_TOKENS', displayName: 'PROMPT_TOKENS', required: false, defaultMatch: false, display: true, type: 'string', readOnly: false, removed: false },
              { id: 'COMPLETION_TOKENS', displayName: 'COMPLETION_TOKENS', required: false, defaultMatch: false, display: true, type: 'string', readOnly: false, removed: false },
              { id: 'TOTAL_TOKENS', displayName: 'TOTAL_TOKENS', required: false, defaultMatch: false, display: true, type: 'string', readOnly: false, removed: false },
            ],
            attemptToConvertTypes: false,
            convertFieldsToString: false,
          },
          options: {},
        },
      },
      {
        id: 'sandbox-token-calc',
        name: "Call 'SWF_AI_Token_Consumption'",
        type: 'n8n-nodes-base.executeWorkflow',
        typeVersion: 1.2,
        position: [660, -160],
        parameters: {
          workflowId: {
            __rl: true,
            value: 'ZJIZAiPJUcDp9vkH',
            mode: 'list',
            cachedResultName: 'SWF_AI_Token_Consumption',
          },
          workflowInputs: {
            mappingMode: 'defineBelow',
            value: {
              'Execution-Id': '={{ $json["execution ID"] }}',
            },
            matchingColumns: ['Execution-Id'],
            schema: [
              { id: 'Execution-Id', displayName: 'Execution-Id', required: false, defaultMatch: false, display: true, canBeUsedToMatch: true, type: 'string', removed: false },
            ],
            attemptToConvertTypes: false,
            convertFieldsToString: true,
          },
          options: {},
        },
      },
      {
        id: 'sandbox-resp',
        name: 'Respond to Webhook',
        type: 'n8n-nodes-base.respondToWebhook',
        typeVersion: 1.4,
        position: [880, 0],
        parameters: {
          respondWith: 'json',
          responseBody: "={{ $('Execute VectorSearch').item.json }}",
          options: {},
        },
      },
    ],
    connections: {
      Webhook: { main: [[{ node: 'Insert Audit Log', type: 'main', index: 0 }]] },
      'Insert Audit Log': { main: [[{ node: 'Execute VectorSearch', type: 'main', index: 0 }]] },
      'Execute VectorSearch': {
        main: [[
          { node: "Call 'SWF_AI_Token_Consumption'", type: 'main', index: 0 },
          { node: 'Update Audit Log', type: 'main', index: 0 },
          { node: 'Respond to Webhook', type: 'main', index: 0 },
        ]],
      },
      'Update Audit Log': { main: [[]] },
      "Call 'SWF_AI_Token_Consumption'": { main: [[]] },
    },
    settings: { executionOrder: 'v1' },
  };

  let proxyId = existingWf?.id;
  if (!proxyId) {
    const created = await n8nRequest('/workflows', {
      method: 'POST',
      body: JSON.stringify(proxyPayload),
    });
    proxyId = created?.id || created?.data?.id;
  }

  if (proxyId && !existingWf?.active) {
    await n8nRequest(`/workflows/${proxyId}/activate`, { method: 'POST' }).catch(() => {});
  }

  const baseName = String(userName || '').trim() || 'HR Sandbox';
  const cleanEmail = String(userEmail || '').trim();
  const callerName =
    cleanEmail && !baseName.toLowerCase().includes(cleanEmail.toLowerCase())
      ? `${baseName} (${cleanEmail})`
      : baseName;
  const hookUrl = `${getN8nBaseUrl()}/webhook/${webhookPath}`;
  const hookRes = await fetch(hookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      question: cleanQuestion,
      tenant_id: tenant?.company_name || '',
      user_name: callerName,
      user_email: cleanEmail,
    }),
  });

  const data = await hookRes.json().catch(() => ({}));
  if (!hookRes.ok) {
    throw new Error(data?.message || data?.error || `Sandbox workflow failed (HTTP ${hookRes.status})`);
  }

  const rawOutput = String(
    data?.teamsHtml || data?.output || data?.response || data?.answer || JSON.stringify(data)
  );
  const isSufficient = rawOutput.includes('Status: Sufficient Data');
  const cleaned = rawOutput
    .replace(/<\s*br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6]|tr)>/gi, '\n')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/Status:\s*(Sufficient|Insufficient)\s*Data\s*/gi, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return {
    answer: cleaned || rawOutput,
    raw: rawOutput,
    isSufficient,
    workflowId: vectorSearchId,
    proxyId,
    loggedBy: callerName,
  };
}

/**
 * Automatically switches the tenant's deployed SWF_RAG_VectorSearch LLM nodes
 * to a faster/cheaper fallback model when monthly AI budget hits 100%.
 */
export async function applyTenantModelFallback(tenant, fallbackModel = 'models/gemini-2.5-flash') {
  if (!isN8nApiConfigured()) {
    return { applied: false, reason: 'N8N_API_KEY not configured' };
  }
  const targetModel = String(fallbackModel || 'models/gemini-2.5-flash').trim();
  let vectorSearchId =
    (Array.isArray(tenant?.deployed_workflows)
      ? tenant.deployed_workflows.find((w) => w.key === 'vectorSearch')?.id
      : null) || null;

  if (!vectorSearchId && tenant?.n8n_folder_id) {
    const projectId = getN8nProjectId();
    const listRes = await n8nRequest(`/workflows?projectId=${encodeURIComponent(projectId)}&limit=200`, { method: 'GET' });
    const allWfs = listRes?.data || listRes || [];
    const matched = allWfs.find(
      (w) => w.parentFolderId === tenant.n8n_folder_id && String(w.name || '').includes('RAG_VectorSearch')
    );
    if (matched?.id) vectorSearchId = matched.id;
  }

  if (!vectorSearchId && Number(tenant?.id || 1) === 1) {
    vectorSearchId = 'lH0zvCgoFjbiDhdB';
  }
  if (!vectorSearchId) {
    return { applied: false, reason: 'No RAG_VectorSearch workflow found' };
  }

  const wf = await n8nRequest(`/workflows/${vectorSearchId}`, { method: 'GET' });
  const llmTypes = new Set([
    '@n8n/n8n-nodes-langchain.lmChatGoogleGemini',
    '@n8n/n8n-nodes-langchain.lmChatOpenAi',
    '@n8n/n8n-nodes-langchain.lmChatAnthropic',
    '@n8n/n8n-nodes-langchain.lmChatGroq',
  ]);
  let updatedNodes = 0;
  const nextNodes = (wf.nodes || []).map((node) => {
    if (!llmTypes.has(node.type)) return node;
    updatedNodes += 1;
    const nextParams = { ...(node.parameters || {}) };
    if (typeof nextParams.model === 'object' && nextParams.model !== null) {
      nextParams.model = { ...nextParams.model, value: targetModel };
    } else if ('modelName' in nextParams || node.type.includes('GoogleGemini')) {
      nextParams.modelName = targetModel.startsWith('models/') || !node.type.includes('GoogleGemini')
        ? targetModel
        : `models/${targetModel}`;
    } else {
      nextParams.model = targetModel;
    }
    return { ...node, parameters: nextParams };
  });

  if (updatedNodes === 0) {
    return { applied: false, reason: 'No chat LLM nodes found to switch' };
  }

  await n8nRequest(`/workflows/${vectorSearchId}`, {
    method: 'PUT',
    body: JSON.stringify({
      name: wf.name,
      nodes: nextNodes,
      connections: wf.connections,
      settings: wf.settings || { executionOrder: 'v1' },
    }),
  });
  if (wf.active) {
    await n8nRequest(`/workflows/${vectorSearchId}/activate`, { method: 'POST' }).catch(() => {});
  }
  return { applied: true, workflowId: vectorSearchId, fallbackModel: targetModel, updatedNodes };
}

function buildFallbackPolicyDraft({ companyName, question, topic, occurrences, sampleAnswer }) {
  const safeCompany = companyName || 'Our Organization';
  const safeTopic = topic || 'General HR Policies';
  const cleanQ = String(question || '').trim();
  const slug = cleanQ
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'policy-faq';
  const today = new Date().toISOString().slice(0, 10);
  const title = `HR Policy Addendum: ${safeTopic}`;
  const fileName = `FAQ-${slug}.md`;
  const contextNote = sampleAnswer
    ? `\n> **Previous Assistant Context:** ${String(sampleAnswer).slice(0, 280).replace(/\n/g, ' ')}\n`
    : '';

  const content = `# ${title}

**Organization:** ${safeCompany}  
**Category:** ${safeTopic}  
**Effective Date:** ${today}  
**Gap Frequency:** Asked ${occurrences} time(s) by employees

---

## 1. Frequently Asked Question
**Q: ${cleanQ}**

## 2. Official Policy & Guidance
*[HR Review Required: Replace or refine the draft policy statement below before publishing.]*

At ${safeCompany}, employees asking about **${cleanQ}** are covered under the **${safeTopic}** guidelines:

- **Eligibility:** All full-time and eligible employees unless specified otherwise in their employment agreement.
- **Standard Rule:** *[Specify exact entitlement, approval window, limits, or SLA here.]*
- **How to Request / Apply:** Submit your request through the HR self-service portal or contact HR Operations with supporting details at least **[X] business days** in advance.
- **Exceptions & Escalations:** Special cases require written approval from your Reporting Manager and HR Business Partner.${contextNote}

## 3. Related Contacts
- **HR Operations:** Raise a support request in HR Companion or email HR Support.
- **Document Owner:** Human Resources & People Operations
`;

  return { title, fileName, content, modelUsed: 'structured-template' };
}

export async function generatePolicyGapDraft(
  tenant,
  { question, topic = 'General HR Policies', occurrences = 1, sampleAnswer = '', connectors = [] } = {}
) {
  const cleanQuestion = String(question || '').trim();
  if (!cleanQuestion) {
    throw new Error('A question is required to generate a policy draft.');
  }

  const companyName = tenant?.company_name || 'Our Organization';
  const fallback = buildFallbackPolicyDraft({
    companyName,
    question: cleanQuestion,
    topic,
    occurrences,
    sampleAnswer,
  });

  // Resolve Gemini or OpenAI API key from tenant connector or server env
  let geminiKey = process.env.GEMINI_API_KEY || '';
  let openaiKey = process.env.OPENAI_API_KEY || '';
  const preferredModel = String(tenant?.primary_model || 'models/gemini-2.5-flash').replace(/^models\//, '');

  if (isN8nApiConfigured() && Array.isArray(connectors)) {
    const geminiConn = connectors.find((c) => c.provider === 'gemini' && c.n8n_credential_id);
    const openaiConn = connectors.find((c) => c.provider === 'openai' && c.n8n_credential_id);
    if (!geminiKey && geminiConn) {
      const cred = await n8nRequest(`/credentials/${geminiConn.n8n_credential_id}?includeData=true`, { method: 'GET' }).catch(() => ({}));
      geminiKey = cred?.data?.apiKey || cred?.credential?.data?.apiKey || '';
    }
    if (!openaiKey && openaiConn) {
      const cred = await n8nRequest(`/credentials/${openaiConn.n8n_credential_id}?includeData=true`, { method: 'GET' }).catch(() => ({}));
      openaiKey = cred?.data?.apiKey || cred?.credential?.data?.apiKey || '';
    }
  }

  const prompt = [
    `You are a Senior HR Policy Writer for "${companyName}".`,
    `Employees repeatedly asked the following unanswered/low-confidence question (${occurrences}x) under "${topic}":`,
    `Question: "${cleanQuestion}"`,
    sampleAnswer ? `Previous incomplete bot response: "${String(sampleAnswer).slice(0, 500)}"` : '',
    ``,
    `Write a clear, concise, employee-friendly HR Policy FAQ / Addendum in Markdown so HR can review, edit specific numbers/dates if needed, and publish it directly to the company knowledge base.`,
    `Include:`,
    `1. A clear H1 title`,
    `2. The FAQ Question & direct Policy Answer`,
    `3. Key Rules / Eligibility bullet points (mark any company-specific numbers/thresholds with [HR to confirm: ...] rather than inventing fake legal/payroll figures)`,
    `4. Step-by-step Procedure / How to Apply`,
    `5. Exceptions & Escalation Contact`,
    `Do NOT mention RAG, vectors, embeddings, or AI architecture.`,
  ]
    .filter(Boolean)
    .join('\n');

  if (geminiKey) {
    try {
      const modelId = preferredModel.includes('gemini') ? preferredModel : 'gemini-2.5-flash';
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelId)}:generateContent?key=${encodeURIComponent(geminiKey)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.3, maxOutputTokens: 1200 },
        }),
      });
      const data = await res.json().catch(() => ({}));
      const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('').trim();
      if (res.ok && text) {
        return {
          title: fallback.title,
          fileName: fallback.fileName,
          content: text,
          modelUsed: modelId,
        };
      }
    } catch {
      // Fall through to OpenAI or structured template
    }
  }

  if (openaiKey) {
    try {
      const modelId = preferredModel.includes('gpt') ? preferredModel : 'gpt-4o-mini';
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${openaiKey}`,
        },
        body: JSON.stringify({
          model: modelId,
          messages: [{ role: 'user', content: prompt }],
          temperature: 0.3,
          max_tokens: 1200,
        }),
      });
      const data = await res.json().catch(() => ({}));
      const text = data?.choices?.[0]?.message?.content?.trim();
      if (res.ok && text) {
        return {
          title: fallback.title,
          fileName: fallback.fileName,
          content: text,
          modelUsed: modelId,
        };
      }
    } catch {
      // Fall through to structured template
    }
  }

  return fallback;
}

export async function publishPolicyDraftToConnector(
  tenant,
  connector,
  { fileName, content, folderId = '' } = {}
) {
  if (!connector) {
    throw new Error('Please select a connected SharePoint or Google Drive source.');
  }
  if (!['google_drive', 'sharepoint'].includes(connector.provider)) {
    throw new Error('Publishing policy drafts is supported for Google Drive and Microsoft SharePoint connectors.');
  }
  const rawName = String(fileName || '').trim().replace(/[\\/:*?"<>|]/g, '-');
  if (!rawName) {
    throw new Error('File name is required.');
  }
  const cleanFileName = /\.(md|txt)$/i.test(rawName) ? rawName : `${rawName}.md`;
  const cleanContent = String(content || '').trim();
  if (!cleanContent) {
    throw new Error('Draft policy content cannot be empty.');
  }

  if (!isN8nApiConfigured()) {
    return {
      mode: 'dev_simulated',
      file: {
        id: `dev-draft-${Date.now()}`,
        name: cleanFileName,
        mimeType: 'text/markdown',
        webViewLink: null,
      },
      syncResult: {
        mode: 'dev_simulated',
        syncedCount: 1,
        message: `Saved "${cleanFileName}" in local dev mode (configure N8N_API_KEY + OAuth connector to upload live).`,
      },
    };
  }

  if (!connector.n8n_credential_id) {
    throw new Error('Selected connector does not have an active n8n credential. Please reconnect it in Connectors first.');
  }

  const credRes = await n8nRequest(`/credentials/${connector.n8n_credential_id}?includeData=true`, { method: 'GET' }).catch(() => ({}));
  const credData = credRes?.data || credRes?.credential?.data || {};

  if (connector.provider === 'google_drive') {
    let accessToken = credData?.oauthTokenData?.access_token || '';
    if (connector.auth_mode === 'service_account' && credData.email && credData.privateKey) {
      accessToken = await getGoogleServiceAccountToken(credData.email, credData.privateKey);
    } else if (credData.oauthTokenData?.refresh_token && credData.clientId && credData.clientSecret) {
      const tokRes = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: credData.clientId,
          client_secret: credData.clientSecret,
          refresh_token: credData.oauthTokenData.refresh_token,
          grant_type: 'refresh_token',
        }),
      });
      const tokData = await tokRes.json().catch(() => ({}));
      if (tokData.access_token) accessToken = tokData.access_token;
    }

    if (!accessToken) {
      throw new Error('Google Drive OAuth token could not be retrieved from n8n (credential data redacted). Please reconnect Google Drive or upload via Connectors.');
    }

    const targetFolderId = folderId
      ? extractGoogleDriveFolderId(folderId)
      : extractGoogleDriveFolderId(connector.target_resource || '') || 'root';

    const metadata = {
      name: cleanFileName,
      mimeType: 'text/markdown',
      ...(targetFolderId && targetFolderId !== 'root' ? { parents: [targetFolderId] } : {}),
    };
    const boundary = `tgh_boundary_${Date.now()}`;
    const multipartBody = [
      `--${boundary}`,
      'Content-Type: application/json; charset=UTF-8',
      '',
      JSON.stringify(metadata),
      `--${boundary}`,
      'Content-Type: text/markdown; charset=UTF-8',
      '',
      cleanContent,
      `--${boundary}--`,
      '',
    ].join('\r\n');

    const uploadRes = await fetch(
      'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true&fields=id,name,mimeType,webViewLink',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': `multipart/related; boundary=${boundary}`,
        },
        body: multipartBody,
      }
    );
    const uploaded = await uploadRes.json().catch(() => ({}));
    if (!uploadRes.ok || !uploaded.id) {
      throw new Error(uploaded?.error?.message || `Google Drive upload failed (${uploadRes.status})`);
    }

    const syncResult = await syncSelectedFilesToPinecone(tenant, connector, [
      {
        id: uploaded.id,
        name: uploaded.name || cleanFileName,
        mimeType: uploaded.mimeType || 'text/markdown',
        parentFolderId: targetFolderId,
        isFolder: false,
      },
    ]).catch((e) => ({ mode: 'uploaded_only', warning: e.message }));

    return {
      mode: 'uploaded_and_synced',
      file: {
        id: uploaded.id,
        name: uploaded.name || cleanFileName,
        mimeType: uploaded.mimeType || 'text/markdown',
        webViewLink: uploaded.webViewLink || null,
      },
      syncResult,
    };
  }

  // Microsoft SharePoint upload via Graph API
  let accessToken = credData?.oauthTokenData?.access_token || '';
  if (credData.tenantId && credData.clientId && credData.clientSecret) {
    const tokRes = await fetch(`https://login.microsoftonline.com/${encodeURIComponent(credData.tenantId)}/oauth2/v2.0/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: credData.clientId,
        client_secret: credData.clientSecret,
        scope: 'https://graph.microsoft.com/.default',
        grant_type: 'client_credentials',
      }),
    });
    const tokData = await tokRes.json().catch(() => ({}));
    if (tokData.access_token) accessToken = tokData.access_token;
  }

  if (!accessToken) {
    throw new Error('SharePoint OAuth token could not be retrieved from n8n. Please reconnect SharePoint in Connectors.');
  }

  const targetFolderId = String(folderId || connector.target_resource || 'root').trim() || 'root';
  const uploadUrl =
    targetFolderId === 'root'
      ? `https://graph.microsoft.com/v1.0/sites/root/drive/root:/${encodeURIComponent(cleanFileName)}:/content`
      : `https://graph.microsoft.com/v1.0/sites/root/drive/items/${encodeURIComponent(targetFolderId)}:/${encodeURIComponent(cleanFileName)}:/content`;

  const uploadRes = await fetch(uploadUrl, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'text/markdown; charset=utf-8',
    },
    body: cleanContent,
  });
  const uploaded = await uploadRes.json().catch(() => ({}));
  if (!uploadRes.ok || !uploaded.id) {
    throw new Error(uploaded?.error?.message || `SharePoint upload failed (${uploadRes.status})`);
  }

  const syncResult = await syncSelectedFilesToPinecone(tenant, connector, [
    {
      id: uploaded.id,
      name: uploaded.name || cleanFileName,
      mimeType: 'text/markdown',
      parentFolderId: targetFolderId,
      isFolder: false,
    },
  ]).catch((e) => ({ mode: 'uploaded_only', warning: e.message }));

  return {
    mode: 'uploaded_and_synced',
    file: {
      id: uploaded.id,
      name: uploaded.name || cleanFileName,
      mimeType: 'text/markdown',
      webViewLink: uploaded.webUrl || null,
    },
    syncResult,
  };
}
