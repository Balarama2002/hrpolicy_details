# HR Companion — Complete Platform Capabilities

**HR Companion** is an enterprise-grade, multi-tenant AI workplace platform embedded natively into **Microsoft Teams** (and extensible to Slack and Google Chat). It unifies **conversational HR policy intelligence**, **actionable employee workflows** (such as leave inquiries/applications and automated Jira ticket escalations), a **no-code UI-driven Connector Hub**, **multi-tenant SaaS administration**, **AI FinOps quota governance**, and **zero-trust enterprise security**.

---

## 1. Conversational AI & Actionable HR Workflows

- **Native Microsoft Teams & Multi-Channel Experience:** Employees interact directly inside Microsoft Teams (with connector support for Slack and Google Chat) as well as via the in-portal **Test Companion Widget** (`src/components/TestCompanionWidget.jsx`) for live sandbox testing.
- **Policy-Grounded RAG Pipeline:** Retrieves answers strictly from organization-approved HR documents indexed in isolated tenant vector namespaces, preventing hallucinations and citing source policies.
- **Actionable Transactional Workflows (Beyond Static Q&A):**
  - **Leave Management & Personal Queries:** Connects to employee leave records (`Leave_Data_Table` / HRIS connectors) to answer personal leave balance questions and support leave workflows.
  - **Automated Support Escalation:** When documentation is missing or ambiguous (*Insufficient Data*), the assistant automatically raises a **Jira** (or ITSM) ticket with full conversation context and checks for duplicate tickets before creation.
- **Privacy-Aware Semantic Caching:**
  - General HR policy questions leverage vector semantic caching for sub-second responses and reduced LLM token spend.
  - Responses backed by personal/transactional tool calls (such as personal leave records) **automatically bypass the shared semantic cache** so one employee's data is never served to another.
- **Interactive Adaptive Cards:** Every response includes interactive **👍 Helpful**, **👎 Not Helpful**, and **🎟️ Raise a Ticket** actions, cryptographically signed with **HMAC-SHA256** to prevent tampering or replay.

---

## 2. No-Code, UI-Driven Multi-Tenant Connector Hub

Implemented in `src/components/connectors/ConnectorHubPage.jsx` and orchestrated dynamically by `server/services/n8nConnectorProvisioner.js`:

- **Connect Enterprise Apps Directly from the UI:** Organization admins configure credentials, browse folders/repositories, and activate integrations straight from the web portal—**without writing backend code or redeploying services**.
- **Automated Dynamic Workflow Provisioning:** Saving connectors in the UI automatically provisions:
  1. A dedicated tenant folder (`<CompanyName>_HR_Agent`) in n8n.
  2. Tenant-scoped credentials (`<CompanyName>_<Provider>`) in n8n Credential Manager.
  3. Isolated tenant workflows cloned from master templates (`vectorSearch`, `ingestion`, `teamsAgent`, `slackAgent`, `alerts`, `notifyCustomer`, `returnNotifyCustomer`, `jiraStatusSync`, `duplicateTicketCheck`) with isolated `pineconeNamespace` bindings.
- **Supported Connector Catalog (7 Categories, 29+ Providers):**
  - **Document Sources & Drives:** Google Drive (Service Account JSON / OAuth2 + live folder browser), AWS S3, Microsoft SharePoint (App-Only / OAuth2), Microsoft OneDrive, Dropbox, Box, SFTP Server, Azure Blob Storage.
  - **Messaging & Collaboration Channels:** Microsoft Teams (Webhook / OAuth2), Slack (Bot Token / Webhook), Google Chat (Webhook / OAuth2).
  - **Vector Databases:** Pinecone, ChromaDB, Supabase (`pgvector`).
  - **LLM Providers:** Google Gemini, OpenAI, Anthropic Claude, Mistral AI, OpenRouter.
  - **Embedding & Reranking Models:** Google Gemini Embeddings, OpenAI Embeddings, Mistral Embed, Cohere Embed & Rerank.
  - **Ticketing & ITSM:** Jira, ServiceNow, Freshservice, Zendesk, Freshdesk.
  - **HRIS & People Platforms:** greytHR, Zoho People, BambooHR, Oracle HCM Cloud, SAP SuccessFactors, Workday.

---

## 3. Multi-Tenant SaaS & Workspace Administration

- **Super Admin Tenant Management (`src/components/superadmin/SuperAdminTenantsPage.jsx`):**
  - Onboard, edit, suspend/activate, and delete customer organizations.
  - Track tenant user counts and plan tiers (`Enterprise`, `Growth`, `Starter`) with interactive bar/pie analytics.
  - Auto-provision initial tenant administrators and bind custom domains (`allowed_domain`).
- **Workspace White-Labeling & Branding (`src/components/settings/TenantSettingsPage.jsx`):**
  - Per-tenant customization of company name, industry, primary contact, custom logo URL, **Bot Display Name**, and **Welcome Message**.
- **Role-Based Access Control (RBAC) & User Directory (`src/components/admin/AdminPortalModal.jsx`):**
  - Granular roles (`super_admin`, `admin`, `hr`, `technical`).
  - Single-user and bulk CSV user provisioning, role updates, account activation/deactivation, and automated lifecycle email notifications (`user_created`, `role_updated`, `user_deleted`, `sync_users`).

---

## 4. Closed-Loop Ticketing & Policy Gap Intelligence

- **Employee & HR Jira Ticket Hub (`src/components/tickets/JiraTicketsPage.jsx`):**
  - Dedicated ticket tracking view with live status sync (`/webhook/sync-jira-ticket-status`), search/status filtering, and **24-hour SLA tracking** (`OK`, `At Risk` >= 12h, `Breached` >= 24h, `Done`).
  - Employees see strictly their own tickets; HR and Admins see organization-wide escalations.
- **Policy Gap Dashboard (`src/components/analytics/PolicyGapsPage.jsx` & `src/components/PolicyGapCard.jsx`):**
  - Automatically groups *Insufficient Data* queries and negative feedback into policy topic clusters (*Leave & Holidays*, *Payroll, Tax & Payslips*, *WFH & Attendance*, *Benefits, Travel & Claims*, *Onboarding & Exit*, *IT, Access & Portals*).
  - Highlights **Top Recurring Unanswered Questions** (with employee counts and linked `KAN-*` Jira tickets) so HR knows exactly which policies to write or clarify.
  - One-click **CSV export** with spreadsheet formula-injection neutralization.
- **Executive Analytics & Audit Logs (`src/components/KpiCards.jsx`, `SearchTrendChart.jsx`, `ResolutionPieChart.jsx`, `AuditLogTable.jsx`, `QueryDetailModal.jsx`):**
  - Real-time KPIs (total queries, resolution rate, feedback score, escalated tickets), date-range/preset filtering (`Today`, `7D`, `Month`, `Year`, `All`), and full query-detail inspection.

---

## 5. AI FinOps, Token Telemetry & Quota Governance

Implemented across `src/services/quotaService.js`, `src/components/UserQuotaIndicator.jsx`, `src/components/TokenAnalyticsChart.jsx`, `src/components/TopTokenUsersCard.jsx`, and `server/server.js`:

- **Pre-Flight Daily Quota Gate (`/api/quota`):** Checks each user's daily message count and token consumption **before** invoking the LLM, stopping over-budget requests at 100% rather than after overspending.
- **Configurable Limits & Timezone Alignment:** Admins configure `dailyMessageLimit`, `dailyTokenLimit`, and `alertIntervalHours` from the portal, aligned to daily business midnight resets (IST `Asia/Kolkata`).
- **Granular Token Telemetry:** Tracks prompt tokens, completion tokens, total tokens, estimated USD cost, and top token consumers (`TopTokenUsersCard`).
- **Self-Service & Admin Quota Controls:**
  - Employees see live personal quota progress bars (`UserQuotaIndicator`).
  - Admins can reset individual employee quotas or trigger a global daily reset, with **proactive Microsoft Teams breach alerts** dispatched automatically when thresholds are crossed.

---

## 6. Enterprise Security & Zero-Trust Architecture

Hardened across `server/server.js`, `src/`, `docker-compose.yml`, and `supabase_schema.sql`:

- **Microsoft Entra ID (Azure AD) SSO Only:** Corporate domain restriction (`COMPANY_DOMAIN`), directory provisioning verification (`is_active = 1`), and OAuth `state` bound to an `HttpOnly`, `SameSite=Lax` cookie to prevent Login CSRF.
- **Cryptographic Session Enforcement:** HMAC-SHA256 signed bearer tokens verified with `crypto.timingSafeEqual`, 24-hour expiry, 10-minute UI inactivity auto-logout, and live database checks (`requireActiveSession` / `requireAdmin`) so disabled, deleted, or demoted users lose access immediately.
- **Zero-Trust Upstream Proxy (`/api/proxy`):** Strict URL host/path allowlisting, server-side injection of n8n Basic Auth credentials (never exposed to browser clients), and **server-side per-user PII filtering** on `/webhook/hr-agent-analytics-live` for non-HR/non-admin roles.
- **Defense-in-Depth Hardening:**
  - Zero hardcoded passwords or wildcard admin promotions; environment-variable-only secrets.
  - Parameterized `mysql2` (`^3.25.0`) `pool.execute()` queries, auth rate limiting, and `127.0.0.1` localhost-bound Docker service ports behind Traefik TLS.
  - Stored XSS elimination (`QueryDetailModal` plain-text rendering), CSV formula-injection neutralization, and strict authenticated Supabase RLS policies.
