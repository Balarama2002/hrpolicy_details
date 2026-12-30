import React, { useEffect, useState } from 'react';
import {
  Settings,
  Building2,
  Sparkles,
  Upload,
  Check,
  Loader2,
  AlertCircle,
  Globe,
  ShieldCheck,
  Bot,
  MessageSquare,
  Gauge,
  Shield,
  RefreshCw,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import ProviderLogo from '../connectors/ProviderLogo';

export default function TenantSettingsPage({ logs = [] }) {
  const { user, isSuperAdmin, getTenantSettings, updateTenantBranding, updateUserBranding, listAdminAuditLogs, listConnectors } = useAuth();
  const [tenant, setTenant] = useState(null);
  const [connectedLlms, setConnectedLlms] = useState([]);
  const [vectorDbProvider, setVectorDbProvider] = useState('pinecone');
  const [adminAuditLogs, setAdminAuditLogs] = useState([]);
  const [isLoadingAudit, setIsLoadingAudit] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  // Editable fields
  const [companyName, setCompanyName] = useState('');
  const [industry, setIndustry] = useState('Technology');
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [botDisplayName, setBotDisplayName] = useState('');
  const [welcomeMessage, setWelcomeMessage] = useState('');
  const [monthlyTokenBudget, setMonthlyTokenBudget] = useState('5000000');
  const [monthlyDollarBudget, setMonthlyDollarBudget] = useState('50');
  const [primaryModel, setPrimaryModel] = useState('');
  const [fallbackModel, setFallbackModel] = useState('');
  const [usePrimaryAsFallback, setUsePrimaryAsFallback] = useState(false);
  const [stakeholderEmails, setStakeholderEmails] = useState('');

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      setIsLoading(true);
      setErrorMessage('');
      try {
        const tid = Number(user?.tenant_id || 1);
        const [res, connRes, vecRes] = await Promise.all([
          getTenantSettings(tid),
          listConnectors?.(tid, 'llm').catch(() => []),
          listConnectors?.(tid, 'vector_db').catch(() => []),
        ]);
        const llmList = (Array.isArray(connRes) ? connRes : (connRes?.connectors || []))
          .filter((c) => c.category === 'llm' && (c.target_resource || c.config_summary));
        const vecList = Array.isArray(vecRes) ? vecRes : (vecRes?.connectors || []);
        if (mounted) {
          setConnectedLlms(llmList);
          if (vecList[0]?.provider) setVectorDbProvider(vecList[0].provider);
        }
        const firstLlmModel = llmList[0] ? (llmList[0].target_resource || llmList[0].config_summary || '') : '';
        const t = res?.tenant || res;
        if (mounted && t) {
          setTenant(t);
          setCompanyName(t.company_name || user?.company_name || '');
          setIndustry(t.industry || 'Technology');
          setContactName(t.primary_contact_name || '');
          setContactEmail(t.primary_contact_email || '');
          setLogoUrl(t.logo_url || '');
          setBotDisplayName(t.bot_display_name || '');
          setWelcomeMessage(t.welcome_message || '');
          setMonthlyTokenBudget(String(t.monthly_token_budget || 5000000));
          setMonthlyDollarBudget(String(t.monthly_dollar_budget || 50));
          const resolvedPrimary = t.primary_model || firstLlmModel || '';
          const useSame = Boolean(t.use_primary_as_fallback);
          setPrimaryModel(resolvedPrimary);
          setUsePrimaryAsFallback(useSame);
          setFallbackModel(useSame ? resolvedPrimary : (t.fallback_model || firstLlmModel || ''));
          setStakeholderEmails(t.stakeholder_emails || t.primary_contact_email || '');
        }
      } catch (err) {
        if (mounted) setErrorMessage(err.message || 'Failed to load workspace settings.');
      } finally {
        if (mounted) setIsLoading(false);
      }
    };
    load();
    return () => {
      mounted = false;
    };
  }, [user?.tenant_id, getTenantSettings]);

  const loadAuditTrail = async () => {
    setIsLoadingAudit(true);
    try {
      const tid = isSuperAdmin ? 0 : Number(user?.tenant_id || 1);
      const res = await listAdminAuditLogs?.(tid);
      setAdminAuditLogs(Array.isArray(res?.logs) ? res.logs : []);
    } catch {
      setAdminAuditLogs([]);
    } finally {
      setIsLoadingAudit(false);
    }
  };

  useEffect(() => {
    loadAuditTrail();
  }, [user?.tenant_id, isSuperAdmin]);

  const handleLogoUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 512 * 1024) {
      setErrorMessage('Logo image must be under 500 KB.');
      return;
    }
    setErrorMessage('');
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setLogoUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (isSaving) return;
    setErrorMessage('');
    setSuccessMessage('');

    const cleanCompany = companyName.trim();
    if (!cleanCompany) {
      setErrorMessage('Company Name is required.');
      return;
    }

    setIsSaving(true);
    try {
      const payload = {
        id: Number(user?.tenant_id || tenant?.id || 1),
        company_name: cleanCompany,
        industry: industry.trim() || 'Technology',
        primary_contact_name: contactName.trim(),
        primary_contact_email: contactEmail.trim().toLowerCase(),
        logo_url: logoUrl.trim(),
        bot_display_name: botDisplayName.trim(),
        welcome_message: welcomeMessage.trim(),
        monthly_token_budget: Math.max(10000, Number(monthlyTokenBudget) || 5000000),
        monthly_dollar_budget: Math.max(1, Number(monthlyDollarBudget) || 50),
        primary_model: primaryModel,
        use_primary_as_fallback: usePrimaryAsFallback,
        fallback_model: usePrimaryAsFallback ? primaryModel : fallbackModel,
        stakeholder_emails: stakeholderEmails.trim(),
      };
      const res = await updateTenantBranding(payload);
      if (res?.tenant) setTenant(res.tenant);
      updateUserBranding({
        company_name: cleanCompany,
        logo_url: logoUrl.trim() || null,
        bot_display_name: botDisplayName.trim() || null,
        welcome_message: welcomeMessage.trim() || null,
      });
      setSuccessMessage('✓ Workspace settings and custom branding saved!');
      loadAuditTrail();
    } catch (err) {
      setErrorMessage(err.message || 'Failed to save workspace settings.');
    } finally {
      setIsSaving(false);
    }
  };

  const previewTitle =
    botDisplayName.trim() ||
    (companyName.trim() ? `${companyName.trim()} HR Companion` : 'HR Companion');

  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  const monthlyUsage = (logs || []).reduce(
    (acc, r) => {
      const ts = new Date(r.createdAt).getTime();
      if (!Number.isNaN(ts) && ts >= monthStart) {
        acc.tokens += Number(r.totalTokens || 0);
        acc.cost += Number(r.estimatedCostUsd ?? r.estimatedCost ?? 0);
      }
      return acc;
    },
    { tokens: 0, cost: 0 }
  );
  const tokCap = Math.max(1, Number(monthlyTokenBudget) || 5000000);
  const usdCap = Math.max(1, Number(monthlyDollarBudget) || 50);
  const tokenPctRaw = (monthlyUsage.tokens / tokCap) * 100;
  const dollarPctRaw = (monthlyUsage.cost / usdCap) * 100;
  const tokenPct = Math.min(100, Math.round(tokenPctRaw));
  const dollarPct = Math.min(100, Math.round(dollarPctRaw));
  const dollarPctLabel = dollarPctRaw > 0 && dollarPctRaw < 1 ? `${dollarPctRaw.toFixed(2)}%` : `${dollarPct}%`;
  const dollarBarWidth = monthlyUsage.cost > 0 ? Math.max(2, Math.min(100, dollarPctRaw)) : 0;
  const usedPct = Math.max(tokenPct, dollarPct);

  if (isLoading) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-12 flex items-center justify-center gap-2 text-sm text-slate-500">
        <Loader2 className="w-4 h-4 animate-spin text-indigo-500" />
        <span>Loading enterprise workspace settings...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* Header */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
            <Settings className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white tracking-tight">
              Enterprise Workspace &amp; Brand Settings
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              View your organization details and customize your company logo, bot display name, and welcome message
            </p>
          </div>
        </div>
      </div>

      {errorMessage && (
        <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/25 text-xs text-rose-600 dark:text-rose-300 font-medium flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
          <button type="button" onClick={() => setErrorMessage('')} className="hover:underline cursor-pointer">Dismiss</button>
        </div>
      )}

      {successMessage && (
        <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-700 dark:text-emerald-300 font-medium flex items-center justify-between">
          <span>{successMessage}</span>
          <button type="button" onClick={() => setSuccessMessage('')} className="hover:underline cursor-pointer">Dismiss</button>
        </div>
      )}

      {/* Read-only Enterprise Metadata */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
            <Globe className="w-3.5 h-3.5 text-indigo-500" /> Allowed Domain
          </div>
          <div className="mt-1.5 text-sm font-mono font-bold text-indigo-600 dark:text-indigo-400">
            {tenant?.allowed_domain || '—'}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" /> Plan &amp; Status
          </div>
          <div className="mt-1.5 flex items-center gap-2">
            <span className="text-sm font-bold text-slate-900 dark:text-white capitalize">
              {tenant?.plan_tier || 'enterprise'}
            </span>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 capitalize">
              {tenant?.status || 'active'}
            </span>
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm flex items-center gap-3">
          <ProviderLogo providerId={vectorDbProvider} size={36} />
          <div className="min-w-0">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Workspace Namespace ({vectorDbProvider})
            </div>
            <div className="mt-1 text-xs font-mono font-semibold text-slate-700 dark:text-slate-200 truncate">
              {tenant?.pinecone_namespace || '—'}
            </div>
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Onboarded On</div>
          <div className="mt-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
            {tenant?.created_at
              ? new Date(tenant.created_at).toLocaleDateString('en-US', {
                  month: 'short',
                  day: 'numeric',
                  year: 'numeric',
                })
              : '—'}
          </div>
        </div>
      </div>

      {/* Form + Live Preview */}
      <form onSubmit={handleSave} className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 shadow-sm space-y-5">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">Organization &amp; Brand Customization</h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              Changes apply immediately across the navigation header and employee assistant experience.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Company Name *
              </label>
              <input
                type="text"
                required
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Industry / Sector
              </label>
              <input
                type="text"
                value={industry}
                onChange={(e) => setIndustry(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Primary Contact Name
              </label>
              <input
                type="text"
                value={contactName}
                onChange={(e) => setContactName(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Primary Contact Email
              </label>
              <input
                type="email"
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30 font-mono"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Bot Display Name
              </label>
              <input
                type="text"
                placeholder="e.g. Acme HR Companion"
                value={botDisplayName}
                onChange={(e) => setBotDisplayName(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Company Logo (Upload Image or Paste URL)
              </label>
              <div className="flex flex-wrap items-center gap-2.5">
                {logoUrl && (
                  <img
                    src={logoUrl}
                    alt="Company Logo Preview"
                    className="w-10 h-10 rounded-xl object-contain border border-slate-200 dark:border-slate-700 bg-white p-1 shrink-0"
                  />
                )}
                <input
                  type="text"
                  placeholder="https://company.com/logo.png or upload an image"
                  value={logoUrl}
                  onChange={(e) => setLogoUrl(e.target.value)}
                  className="flex-1 min-w-[200px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                />
                <label className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 hover:bg-indigo-100 cursor-pointer inline-flex items-center gap-1.5 shrink-0">
                  <Upload className="w-3.5 h-3.5" />
                  <span>Upload Logo</span>
                  <input type="file" accept="image/*" onChange={handleLogoUpload} className="hidden" />
                </label>
                {logoUrl && (
                  <button
                    type="button"
                    onClick={() => setLogoUrl('')}
                    className="px-2.5 py-2 rounded-xl text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>

            <div className="md:col-span-2">
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Welcome Message
              </label>
              <textarea
                rows={3}
                placeholder="e.g. Hi! Ask me anything about company leave, payroll, or IT policies."
                value={welcomeMessage}
                onChange={(e) => setWelcomeMessage(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
              />
            </div>
          </div>

          {/* AI Budget & Automatic Model Fallback */}
          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Gauge className="w-4 h-4 text-indigo-500" />
                <div>
                  <h4 className="text-xs font-bold text-slate-900 dark:text-white">
                    Monthly AI Budget &amp; Automatic Model Fallback
                  </h4>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Sends HR/Admin alerts at 80% &amp; 100%, and automatically switches to the fallback model at 100%.
                  </p>
                </div>
              </div>
              <span
                className={`px-2.5 py-1 rounded-full text-[10px] font-bold border self-start ${
                  usedPct >= 100
                    ? 'bg-rose-500/10 text-rose-600 border-rose-500/25'
                    : usedPct >= 80
                    ? 'bg-amber-500/10 text-amber-600 border-amber-500/25'
                    : 'bg-emerald-500/10 text-emerald-600 border-emerald-500/25'
                }`}
              >
                {usedPct >= 100 ? '100% Fallback Active' : usedPct >= 80 ? '80% Warning' : `${usedPct}% Used This Month`}
              </span>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3">
              <div>
                <div className="flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-300 font-semibold mb-1">
                  <span>Token Budget: {monthlyUsage.tokens.toLocaleString()} / {tokCap.toLocaleString()} tokens</span>
                  <span>{tokenPct}%</span>
                </div>
                <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full transition-all ${tokenPct >= 100 ? 'bg-rose-500' : tokenPct >= 80 ? 'bg-amber-500' : 'bg-indigo-600'}`}
                    style={{ width: `${tokenPct}%` }}
                  />
                </div>
              </div>
              <div>
                <div className="flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-300 font-semibold mb-1">
                  <span>Dollar Budget: ${monthlyUsage.cost.toFixed(4)} / ${usdCap.toFixed(2)} USD</span>
                  <span>{dollarPctLabel}</span>
                </div>
                <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full transition-all ${dollarPct >= 100 ? 'bg-rose-500' : dollarPct >= 80 ? 'bg-amber-500' : 'bg-emerald-500'}`}
                    style={{ width: `${dollarBarWidth}%` }}
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  Monthly Token Budget
                </label>
                <input
                  type="number"
                  min={10000}
                  step={10000}
                  value={monthlyTokenBudget}
                  onChange={(e) => setMonthlyTokenBudget(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30 font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  Monthly Dollar Budget ($ USD)
                </label>
                <input
                  type="number"
                  min={1}
                  step={1}
                  value={monthlyDollarBudget}
                  onChange={(e) => setMonthlyDollarBudget(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30 font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  Stakeholder Alert Emails (80% / 100%)
                </label>
                <input
                  type="text"
                  placeholder="hr@company.com, cto@company.com"
                  value={stakeholderEmails}
                  onChange={(e) => setStakeholderEmails(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30 font-mono"
                />
              </div>
            </div>

            {/* 2 Separate Model Sections (Auto-populated from Connectors -> LLM Model Providers) */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                  1. Primary LLM Model
                </div>
                <select
                  value={primaryModel}
                  disabled={connectedLlms.length === 0}
                  onChange={(e) => {
                    const next = e.target.value;
                    setPrimaryModel(next);
                    if (usePrimaryAsFallback) setFallbackModel(next);
                  }}
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30 disabled:opacity-60"
                >
                  {connectedLlms.length === 0 ? (
                    <option value="">No LLM provider connected yet (Connectors → AI &amp; Vector DB)</option>
                  ) : (
                    <>
                      <option value="">Select connected Primary model...</option>
                      {connectedLlms.map((c) => {
                        const modelVal = c.target_resource || c.config_summary || c.provider;
                        return (
                          <option key={c.id} value={modelVal}>
                            {c.provider.toUpperCase()} — {modelVal}
                          </option>
                        );
                      })}
                    </>
                  )}
                </select>
                <p className="text-[10px] text-slate-400">
                  Auto-populated from your connected LLM providers in Connectors → AI &amp; Vector DB.
                </p>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                    2. Fallback LLM Model
                  </div>
                  {usePrimaryAsFallback && (
                    <span className="px-2 py-0.5 rounded-full text-[9px] font-bold bg-indigo-500/10 text-indigo-600 dark:text-indigo-300 border border-indigo-500/20">
                      Same as Primary (via Connectors)
                    </span>
                  )}
                </div>
                <select
                  value={usePrimaryAsFallback ? primaryModel : fallbackModel}
                  disabled={usePrimaryAsFallback || connectedLlms.length === 0}
                  onChange={(e) => setFallbackModel(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30 disabled:opacity-60"
                >
                  {connectedLlms.length === 0 ? (
                    <option value="">No LLM provider connected yet (Connectors → AI &amp; Vector DB)</option>
                  ) : (
                    <>
                      <option value="">Select connected Fallback model...</option>
                      {connectedLlms.map((c) => {
                        const modelVal = c.target_resource || c.config_summary || c.provider;
                        return (
                          <option key={c.id} value={modelVal}>
                            {c.provider.toUpperCase()} — {modelVal}
                          </option>
                        );
                      })}
                    </>
                  )}
                </select>
                <p className="text-[10px] text-slate-400">
                  Manage the &ldquo;Same as Primary&rdquo; toggle under Connectors → AI &amp; Vector DB → LLM Model Providers.
                </p>
              </div>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex justify-end">
            <button
              type="submit"
              disabled={isSaving}
              className="px-5 py-2.5 rounded-xl text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 shadow-sm inline-flex items-center gap-1.5 cursor-pointer"
            >
              {isSaving ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Saving Settings...</span>
                </>
              ) : (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>Save Workspace &amp; Branding</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Live Brand Preview */}
        <div className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm space-y-4 h-fit">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-indigo-500" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">Live Brand Preview</h3>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden bg-slate-50 dark:bg-slate-950">
            <div className="px-4 py-3 bg-gradient-to-r from-indigo-600 via-blue-600 to-violet-600 text-white flex items-center gap-2.5">
              {logoUrl ? (
                <img key="preview-logo-img" src={logoUrl} alt="Preview" className="w-9 h-9 rounded-lg object-contain bg-white p-0.5 shrink-0" />
              ) : (
                <div key="preview-logo-fallback" className="w-9 h-9 rounded-lg bg-white/20 flex items-center justify-center shrink-0">
                  <Bot className="w-4 h-4 text-white" />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="text-xs font-bold truncate">{previewTitle}</div>
                <div className="text-[10px] text-blue-100 truncate mt-0.5">
                  {companyName || 'Workspace'} Policy Assistant
                </div>
              </div>
            </div>

            <div className="p-4">
              <div className="flex items-start gap-2">
                <div className="w-6 h-6 rounded-lg bg-indigo-100 dark:bg-indigo-900/50 text-indigo-600 dark:text-indigo-300 flex items-center justify-center shrink-0 mt-0.5">
                  <MessageSquare className="w-3.5 h-3.5" />
                </div>
                <div className="flex-1 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-[11px] text-slate-700 dark:text-slate-200 leading-relaxed">
                  {welcomeMessage.trim() ||
                    'Hi! Ask any HR policy question to verify your synced company documents before employees ask in Teams or Slack.'}
                </div>
              </div>
            </div>
          </div>
        </div>
      </form>

      {/* Admin & Configuration Audit Trail (Settings) */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 shadow-sm space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <ProviderLogo providerId="mysql" size={36} />
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Admin &amp; Configuration Audit Trail
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Stored in MySQL (`admin_audit_logs`) — tracks role changes, user imports, connector updates, branding/budget edits, and quota resets.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={loadAuditTrail}
            className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoadingAudit ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>

        <div className="bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-100/80 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 uppercase tracking-wider text-[10px]">
                  <th className="py-2.5 px-4 font-bold">Time</th>
                  <th className="py-2.5 px-4 font-bold">Actor</th>
                  <th className="py-2.5 px-4 font-bold">Action</th>
                  <th className="py-2.5 px-4 font-bold">Target</th>
                  <th className="py-2.5 px-4 font-bold">Before → After</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
                {isLoadingAudit ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-400">
                      Loading admin audit trail...
                    </td>
                  </tr>
                ) : adminAuditLogs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-400">
                      No administrative changes logged yet.
                    </td>
                  </tr>
                ) : (
                  adminAuditLogs.map((entry) => (
                    <tr key={entry.id} className="hover:bg-white/70 dark:hover:bg-slate-900/60">
                      <td className="py-2.5 px-4 whitespace-nowrap text-slate-500 dark:text-slate-400">
                        {entry.created_at ? new Date(entry.created_at).toLocaleString() : '—'}
                      </td>
                      <td className="py-2.5 px-4">
                        <div className="font-semibold text-slate-800 dark:text-slate-200">{entry.actor_name || 'Admin'}</div>
                        <div className="text-[10px] font-mono text-slate-400">{entry.actor_email}</div>
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-500/10 text-indigo-600 dark:text-indigo-300 border border-indigo-500/20">
                          {entry.action_type}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 font-mono text-[11px] text-slate-700 dark:text-slate-300">
                        {entry.target_resource || '—'}
                      </td>
                      <td className="py-2.5 px-4 text-[11px] text-slate-600 dark:text-slate-300 max-w-xs truncate">
                        {entry.before_value || entry.after_value
                          ? `${entry.before_value || '—'} → ${entry.after_value || '—'}`
                          : '—'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
