import React, { useState, useEffect, useMemo } from 'react';
import {
  Building2, Users, Layers, CheckCircle2, Plus, Search, RefreshCw,
  Trash2, ShieldCheck, Globe, Loader2, AlertCircle, Check, X, BarChart3, PieChart as PieIcon, Pencil
} from 'lucide-react';
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  PieChart, Pie, Cell
} from 'recharts';
import { useAuth } from '../../context/AuthContext';

const PLAN_COLORS = {
  enterprise: '#6366f1',
  growth: '#3b82f6',
  starter: '#10b981',
};

export default function SuperAdminTenantsPage({ theme = 'dark' }) {
  const { user, listTenants, addTenant, updateTenant, updateTenantStatus, deleteTenant, updateUserBranding } = useAuth();
  const isDark = theme === 'dark';

  const [tenants, setTenants] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isAdding, setIsAdding] = useState(false);
  const [editingTenantId, setEditingTenantId] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [planFilter, setPlanFilter] = useState('all');
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  // Form state
  const [companyName, setCompanyName] = useState('');
  const [allowedDomain, setAllowedDomain] = useState('');
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [industry, setIndustry] = useState('Technology');
  const [planTier, setPlanTier] = useState('enterprise');
  const [logoUrl, setLogoUrl] = useState('');
  const [botDisplayName, setBotDisplayName] = useState('');
  const [welcomeMessage, setWelcomeMessage] = useState('');
  const [autoProvisionAdmin, setAutoProvisionAdmin] = useState(true);

  const loadTenants = async () => {
    setIsLoading(true);
    setErrorMessage('');
    try {
      const data = await listTenants();
      setTenants(Array.isArray(data) ? data : (data?.tenants || []));
    } catch (err) {
      setErrorMessage(err.message || 'Failed to load customer organizations.');
      setTenants([]);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadTenants();
  }, []);

  const stats = useMemo(() => {
    const totalCustomers = tenants.length;
    const activeCustomers = tenants.filter(t => t.status === 'active').length;
    const suspendedCustomers = totalCustomers - activeCustomers;
    const totalUsers = tenants.reduce((acc, t) => acc + Number(t.user_count || 0), 0);

    const barData = tenants.map(t => ({
      name: (t.company_name || 'Org').length > 16
        ? `${t.company_name.slice(0, 15)}…`
        : (t.company_name || 'Org'),
      fullName: t.company_name,
      users: Number(t.user_count || 0),
    }));

    const tierCounts = tenants.reduce((acc, t) => {
      const tier = (t.plan_tier || 'enterprise').toLowerCase();
      acc[tier] = (acc[tier] || 0) + 1;
      return acc;
    }, {});

    const pieData = Object.entries(tierCounts).map(([tier, value]) => ({
      name: tier.charAt(0).toUpperCase() + tier.slice(1),
      value,
      color: PLAN_COLORS[tier] || '#64748b',
    }));

    return { totalCustomers, activeCustomers, suspendedCustomers, totalUsers, barData, pieData };
  }, [tenants]);

  const filteredTenants = useMemo(() => {
    return tenants.filter(t => {
      const matchesSearch =
        (t.company_name || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
        (t.allowed_domain || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
        (t.primary_contact_email || '').toLowerCase().includes(searchTerm.toLowerCase());
      const matchesPlan = planFilter === 'all' || (t.plan_tier || 'enterprise').toLowerCase() === planFilter;
      return matchesSearch && matchesPlan;
    });
  }, [tenants, searchTerm, planFilter]);

  const resetForm = () => {
    setEditingTenantId(null);
    setCompanyName('');
    setAllowedDomain('');
    setContactName('');
    setContactEmail('');
    setIndustry('Technology');
    setPlanTier('enterprise');
    setLogoUrl('');
    setBotDisplayName('');
    setWelcomeMessage('');
    setAutoProvisionAdmin(true);
  };

  const handleStartEdit = (tenant) => {
    setErrorMessage('');
    setSuccessMessage('');
    setEditingTenantId(tenant.id);
    setCompanyName(tenant.company_name || '');
    setAllowedDomain(tenant.allowed_domain || '');
    setContactName(tenant.primary_contact_name || '');
    setContactEmail(tenant.primary_contact_email || '');
    setIndustry(tenant.industry || 'Technology');
    setPlanTier((tenant.plan_tier || 'enterprise').toLowerCase());
    setLogoUrl(tenant.logo_url || '');
    setBotDisplayName(tenant.bot_display_name || '');
    setWelcomeMessage(tenant.welcome_message || '');
    setIsAdding(true);
  };

  const handleLogoUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 512 * 1024) {
      setErrorMessage('Logo image must be under 500 KB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setLogoUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleAddTenant = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;
    setErrorMessage('');
    setSuccessMessage('');

    const company = companyName.trim();
    let domain = allowedDomain.trim().toLowerCase();
    if (domain && !domain.startsWith('@')) domain = `@${domain}`;

    if (!company || (!editingTenantId && !domain)) {
      setErrorMessage('Company Name and Corporate Email Domain are required.');
      return;
    }

    let adminEmail = contactEmail.trim().toLowerCase();
    if (adminEmail && !adminEmail.includes('@') && domain) {
      adminEmail = `${adminEmail}${domain}`;
    }

    setIsSubmitting(true);
    try {
      if (editingTenantId) {
        await updateTenant({
          id: editingTenantId,
          company_name: company,
          primary_contact_name: contactName.trim(),
          primary_contact_email: adminEmail,
          industry: industry.trim() || 'Technology',
          plan_tier: planTier,
          logo_url: logoUrl.trim(),
          bot_display_name: botDisplayName.trim(),
          welcome_message: welcomeMessage.trim(),
        });
        if (Number(user?.tenant_id) === Number(editingTenantId)) {
          updateUserBranding({
            company_name: company,
            logo_url: logoUrl.trim() || null,
            bot_display_name: botDisplayName.trim() || null,
            welcome_message: welcomeMessage.trim() || null,
          });
        }
        setSuccessMessage(`✓ Customer "${company}" updated successfully!`);
      } else {
        const res = await addTenant({
          company_name: company,
          allowed_domain: domain,
          primary_contact_name: contactName.trim(),
          primary_contact_email: adminEmail,
          industry: industry.trim() || 'Technology',
          plan_tier: planTier,
          logo_url: logoUrl.trim(),
          bot_display_name: botDisplayName.trim(),
          welcome_message: welcomeMessage.trim(),
          provision_admin: autoProvisionAdmin,
        });

        setSuccessMessage(
          `✓ Customer "${company}" (${domain}) onboarded with isolated namespace ${res?.tenant?.pinecone_namespace || ''}!` +
          (res?.provisioned_admin ? ` Primary Admin ${res.provisioned_admin} provisioned.` : '')
        );
      }
      resetForm();
      setIsAdding(false);
      await loadTenants();
    } catch (err) {
      setErrorMessage(err.message || (editingTenantId ? 'Failed to update customer.' : 'Failed to onboard customer.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggleStatus = async (tenant) => {
    const nextStatus = tenant.status === 'active' ? 'suspended' : 'active';
    try {
      await updateTenantStatus(tenant.id, nextStatus);
      setSuccessMessage(`✓ "${tenant.company_name}" status updated to ${nextStatus.toUpperCase()}.`);
      await loadTenants();
    } catch (err) {
      setErrorMessage(err.message || 'Failed to update status.');
    }
  };

  const handleDelete = async (tenant) => {
    if (Number(tenant.id) === 1) return;
    if (!confirm(`Delete customer "${tenant.company_name}" (${tenant.allowed_domain}) and all its associated users?`)) {
      return;
    }
    try {
      await deleteTenant(tenant.id);
      setSuccessMessage(`✓ Removed customer "${tenant.company_name}".`);
      await loadTenants();
    } catch (err) {
      setErrorMessage(err.message || 'Failed to delete customer.');
    }
  };

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 shadow-sm">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-indigo-600 to-blue-600 flex items-center justify-center text-white shadow-lg shadow-indigo-500/20 shrink-0">
            <Building2 className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white">
                Platform Customers & Multi-Tenant Onboarding
              </h2>
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20">
                Super Admin Console
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Onboard enterprise customers, isolate vector namespaces, and monitor tenant adoption across the platform
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={loadTenants}
            className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            title="Refresh customer metrics"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
          </button>

          <button
            type="button"
            onClick={() => {
              if (isAdding) {
                resetForm();
                setIsAdding(false);
              } else {
                resetForm();
                setIsAdding(true);
              }
            }}
            className="px-4 py-2.5 rounded-xl text-xs font-bold text-white bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-500 hover:to-blue-500 active:scale-95 transition-all shadow-md shadow-indigo-500/20 flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{isAdding ? 'Close Form' : 'Onboard New Customer'}</span>
          </button>
        </div>
      </div>

      {/* Notices */}
      {errorMessage && (
        <div className="p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/20 flex items-start gap-3 text-rose-600 dark:text-rose-400 text-xs">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <div className="flex-1 font-medium">{errorMessage}</div>
          <button onClick={() => setErrorMessage('')} className="text-slate-400 hover:text-slate-600">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {successMessage && (
        <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex items-start gap-3 text-emerald-600 dark:text-emerald-400 text-xs">
          <Check className="w-4 h-4 shrink-0 mt-0.5" />
          <div className="flex-1 font-medium">{successMessage}</div>
          <button onClick={() => setSuccessMessage('')} className="text-slate-400 hover:text-slate-600">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Onboard / Edit Customer Form */}
      {isAdding && (
        <form onSubmit={handleAddTenant} className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-500/30 shadow-lg space-y-4 animate-fadeIn">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400 flex items-center gap-2">
              <Building2 className="w-4 h-4" />
              {editingTenantId ? 'Edit Customer Organization Details' : 'New Customer Organization Onboarding'}
            </h3>
            <span className="text-[11px] text-slate-400">
              {editingTenantId
                ? 'Update organization metadata & plan tier'
                : 'Workspace folder & vector namespace are auto-provisioned by the system'}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Company Name *
              </label>
              <input
                type="text"
                required
                placeholder="e.g. Acme Corporation"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Corporate Email Domain *
              </label>
              <input
                type="text"
                required
                disabled={Boolean(editingTenantId)}
                placeholder="@acme.com"
                value={allowedDomain}
                onChange={(e) => setAllowedDomain(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30 font-mono disabled:opacity-60"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Industry / Sector
              </label>
              <input
                type="text"
                placeholder="Technology, Healthcare, Finance..."
                value={industry}
                onChange={(e) => setIndustry(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Tenant Admin Full Name
              </label>
              <input
                type="text"
                placeholder="e.g. Jane Doe"
                value={contactName}
                onChange={(e) => setContactName(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Tenant Admin Email
              </label>
              <input
                type="text"
                placeholder="jane@acme.com"
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30 font-mono"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Plan Tier
              </label>
              <select
                value={planTier}
                onChange={(e) => setPlanTier(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
              >
                <option value="starter">Starter</option>
                <option value="growth">Growth</option>
                <option value="enterprise">Enterprise</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Bot Display Name (Custom Branding)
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
                    alt="Tenant Logo Preview"
                    className="w-9 h-9 rounded-lg object-contain border border-slate-200 dark:border-slate-700 bg-white p-0.5 shrink-0"
                  />
                )}
                <input
                  type="text"
                  placeholder="https://company.com/logo.png or upload a file →"
                  value={logoUrl}
                  onChange={(e) => setLogoUrl(e.target.value)}
                  className="flex-1 min-w-[180px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                />
                <label className="px-3 py-2 rounded-xl text-xs font-semibold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 hover:bg-indigo-100 cursor-pointer shrink-0">
                  Upload Logo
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

            <div className="md:col-span-3">
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Welcome Message (Shown in HR Companion Chat)
              </label>
              <input
                type="text"
                placeholder="e.g. Hi! Ask me anything about company leave, payroll, or IT policies."
                value={welcomeMessage}
                onChange={(e) => setWelcomeMessage(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
              />
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
            {!editingTenantId ? (
              <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoProvisionAdmin}
                  onChange={(e) => setAutoProvisionAdmin(e.target.checked)}
                  className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                <span>Auto-provision Tenant Admin account & send activation email</span>
              </label>
            ) : (
              <span className="text-[11px] text-slate-400">Editing existing customer organization</span>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  resetForm();
                  setIsAdding(false);
                }}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="px-5 py-2 rounded-xl text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 transition-all flex items-center gap-1.5 shadow-sm cursor-pointer"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>{editingTenantId ? 'Saving...' : 'Onboarding...'}</span>
                  </>
                ) : (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>{editingTenantId ? 'Save Changes' : 'Save & Onboard Customer'}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Onboarded Customers</span>
            <div className="w-8 h-8 rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
              <Building2 className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-bold text-slate-900 dark:text-white">{stats.totalCustomers}</div>
          <div className="text-[11px] text-slate-400 mt-1">Isolated organization portals</div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Active Tenants</span>
            <div className="w-8 h-8 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <CheckCircle2 className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-bold text-slate-900 dark:text-white">{stats.activeCustomers}</div>
          <div className="text-[11px] text-emerald-500 font-medium mt-1">
            {stats.suspendedCustomers} suspended
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Total Provisioned Users</span>
            <div className="w-8 h-8 rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center">
              <Users className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-bold text-slate-900 dark:text-white">{stats.totalUsers}</div>
          <div className="text-[11px] text-slate-400 mt-1">Across all customer tenants</div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Data Isolation</span>
            <div className="w-8 h-8 rounded-xl bg-purple-500/10 text-purple-600 dark:text-purple-400 flex items-center justify-center">
              <ShieldCheck className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-bold text-slate-900 dark:text-white">100%</div>
          <div className="text-[11px] text-purple-500 font-medium mt-1">Dedicated vector namespaces</div>
        </div>
      </div>

      {/* Graphical Representation Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Bar Chart: Users per Customer */}
        <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-indigo-500" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Provisioned Users by Customer Organization
              </h3>
            </div>
            <span className="text-[11px] text-slate-400">Live tenant seat count</span>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stats.barData} margin={{ top: 10, right: 16, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={isDark ? '#1e293b' : '#e2e8f0'} vertical={false} />
                <XAxis
                  dataKey="name"
                  tick={{ fill: isDark ? '#94a3b8' : '#64748b', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fill: isDark ? '#94a3b8' : '#64748b', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: isDark ? 'rgba(99,102,241,0.1)' : 'rgba(99,102,241,0.06)' }}
                  contentStyle={{
                    backgroundColor: isDark ? '#0f172a' : '#ffffff',
                    borderColor: isDark ? '#1e293b' : '#e2e8f0',
                    borderRadius: '12px',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="users" name="Provisioned Users" fill="#6366f1" radius={[8, 8, 0, 0]} maxBarSize={48} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Donut Chart: Plan Tier Distribution */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-2">
              <PieIcon className="w-4 h-4 text-blue-500" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Customers by Plan Tier
              </h3>
            </div>
          </div>

          <div className="h-48 w-full relative">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={stats.pieData}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={52}
                  outerRadius={76}
                  paddingAngle={4}
                >
                  {stats.pieData.map((entry, idx) => (
                    <Cell key={idx} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{
                    backgroundColor: isDark ? '#0f172a' : '#ffffff',
                    borderColor: isDark ? '#1e293b' : '#e2e8f0',
                    borderRadius: '12px',
                    fontSize: '12px',
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
              <span className="text-xl font-bold text-slate-900 dark:text-white">{stats.totalCustomers}</span>
              <span className="text-[10px] text-slate-400 uppercase tracking-wider">Tenants</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-4 pt-2 border-t border-slate-100 dark:border-slate-800">
            {stats.pieData.map((item) => (
              <div key={item.name} className="flex items-center gap-1.5 text-xs">
                <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: item.color }} />
                <span className="text-slate-600 dark:text-slate-300 font-medium">{item.name}</span>
                <span className="font-mono font-bold text-slate-900 dark:text-white">({item.value})</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Customer Directory Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Globe className="w-4 h-4 text-indigo-500" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Onboarded Customer Organizations
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
              <input
                type="text"
                placeholder="Search company, domain, admin..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-9 pr-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
              />
            </div>

            <select
              value={planFilter}
              onChange={(e) => setPlanFilter(e.target.value)}
              className="px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300 focus:outline-none"
            >
              <option value="all">All Plans</option>
              <option value="enterprise">Enterprise</option>
              <option value="growth">Growth</option>
              <option value="starter">Starter</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-950/80 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 uppercase tracking-wider text-[10px]">
                <th className="py-3 px-4 font-bold">Company</th>
                <th className="py-3 px-4 font-bold">Allowed Domain</th>
                <th className="py-3 px-4 font-bold">Tenant Admin</th>
                <th className="py-3 px-4 font-bold">Vector Namespace</th>
                <th className="py-3 px-4 font-bold">Members</th>
                <th className="py-3 px-4 font-bold">Connectors</th>
                <th className="py-3 px-4 font-bold">Status</th>
                <th className="py-3 px-4 font-bold">Onboarded On</th>
                <th className="py-3 px-4 font-bold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
              {isLoading ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-slate-400">
                    <div className="flex items-center justify-center gap-2">
                      <Loader2 className="w-4 h-4 animate-spin text-indigo-500" />
                      <span>Loading customer organizations...</span>
                    </div>
                  </td>
                </tr>
              ) : filteredTenants.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-slate-400">
                    No matching customer organizations found.
                  </td>
                </tr>
              ) : (
                filteredTenants.map((t) => {
                  const isPrimary = Number(t.id) === 1;
                  const isActive = t.status === 'active';
                  return (
                    <tr key={t.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30 transition-colors">
                      <td className="py-3.5 px-4">
                        <div className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
                          {t.logo_url && (
                            <img
                              src={t.logo_url}
                              alt={t.company_name}
                              className="w-6 h-6 rounded-md object-contain border border-slate-200 dark:border-slate-700 bg-white p-0.5 shrink-0"
                            />
                          )}
                          <span>{t.company_name}</span>
                          <span className="px-1.5 py-0.5 rounded text-[9px] font-semibold uppercase bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
                            {t.plan_tier || 'enterprise'}
                          </span>
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {t.bot_display_name ? `${t.bot_display_name} • ` : ''}
                          {t.industry || 'Technology'}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 font-mono text-indigo-600 dark:text-indigo-400 font-semibold">
                        {t.allowed_domain}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="text-slate-700 dark:text-slate-200 font-medium">{t.primary_contact_name || '—'}</div>
                        <div className="text-[10px] font-mono text-slate-400">{t.primary_contact_email || ''}</div>
                      </td>
                      <td className="py-3.5 px-4">
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 font-mono text-[10px] text-slate-600 dark:text-slate-300">
                          {t.pinecone_namespace}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 font-mono font-bold text-slate-800 dark:text-slate-200">
                        {t.user_count ?? 0}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="space-y-1.5">
                          <span className="inline-block px-2 py-0.5 rounded-full bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20 font-mono text-[10px] font-bold">
                            {t.connector_count ?? 0} configured
                          </span>
                          {Array.isArray(t.connected_providers) && t.connected_providers.length > 0 && (
                            <div className="flex flex-wrap gap-1 max-w-[220px]">
                              {t.connected_providers.map((prov) => (
                                <span
                                  key={prov}
                                  className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[9px] font-semibold capitalize border border-slate-200/70 dark:border-slate-700/70"
                                >
                                  {String(prov).replace(/_/g, ' ')}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <button
                          type="button"
                          disabled={isPrimary}
                          onClick={() => handleToggleStatus(t)}
                          className={`px-2.5 py-1 rounded-full text-[10px] font-bold border transition-colors ${
                            isActive
                              ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
                              : 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20'
                          } ${isPrimary ? 'cursor-default' : 'cursor-pointer hover:opacity-80'}`}
                          title={isPrimary ? 'Primary platform tenant' : 'Click to toggle Active/Suspended'}
                        >
                          {isActive ? 'Active' : 'Suspended'}
                        </button>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap text-[11px] text-slate-500 dark:text-slate-400">
                        {t.created_at
                          ? new Date(t.created_at).toLocaleString('en-US', {
                              month: 'short',
                              day: 'numeric',
                              year: 'numeric',
                              hour: 'numeric',
                              minute: '2-digit',
                            })
                          : '—'}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleStartEdit(t)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-indigo-500/10 transition-colors cursor-pointer"
                            title="Edit customer details"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={isPrimary}
                            onClick={() => handleDelete(t)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-500/10 transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                            title={isPrimary ? 'Primary platform tenant cannot be deleted' : 'Delete customer'}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
