import React, { useState, useEffect, useMemo, useRef } from 'react';
import { 
  Users, UserPlus, Shield, X, Check, AlertCircle, Loader2, 
  Trash2, RefreshCw, RotateCcw, Crown, Code2, Mail, Building, Clock, Search, ChevronDown, ChevronUp,
  Zap, Send, Bell, Sliders, MessageSquare, AlertTriangle, CheckCircle2, Plus, Minus,
  Upload, Download, FileSpreadsheet, Pencil
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { validateCompanyEmail } from '../../utils/validation';
import { parseUsersCsv, revalidateBulkRows, SAMPLE_USERS_CSV } from '../../utils/csvUsers';
import { 
  getQuotaConfig, 
  saveQuotaConfig, 
  evaluateTodayQuotaUsage, 
  dispatchTeamsQuotaAlert, 
  dispatchTeamsQuotaResetNotification,
  getAlertHistory,
  resetEmployeeQuota,
  resetAllEmployeeQuotas,
  getAlertCooldownStatus,
  DEFAULT_QUOTA_CONFIG 
} from '../../services/quotaService';

export default function AdminPortalModal({ isOpen, onClose, logs = [] }) {
  const { user: currentUser, listUsers, addUser, bulkAddUsers, updateUserRole, updateUser, deleteUser, deleteAllUsers, syncUsers } = useAuth();
  
  // Navigation tabs: 'users' | 'quotas'
  const [activeTab, setActiveTab] = useState('users');
  const isSubmittingRef = useRef(false);

  // Users Directory state
  const [users, setUsers] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSyncingUsers, setIsSyncingUsers] = useState(false);
  const [isDeletingAll, setIsDeletingAll] = useState(false);
  const [selectedUserEmails, setSelectedUserEmails] = useState([]);
  const [isDeletingSelected, setIsDeletingSelected] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [searchTerm, setSearchTerm] = useState('');

  // Add User Form State
  const [isAdding, setIsAdding] = useState(false);
  const [newFullName, setNewFullName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newRole, setNewRole] = useState('technical');
  const [newDepartment, setNewDepartment] = useState('Engineering & IT');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Bulk CSV Upload State
  const [isBulkUploading, setIsBulkUploading] = useState(false);
  const [bulkFileName, setBulkFileName] = useState('');
  const [bulkRows, setBulkRows] = useState([]);
  const [bulkParseError, setBulkParseError] = useState('');
  const [isImportingBulk, setIsImportingBulk] = useState(false);
  const bulkFileInputRef = useRef(null);

  // Inline Directory User Edit State
  const [editingUserEmail, setEditingUserEmail] = useState(null);
  const [editUserForm, setEditUserForm] = useState({ full_name: '', department: '', role: 'technical' });
  const [isSavingUserEdit, setIsSavingUserEdit] = useState(false);

  // Quota & Teams Alerting State
  const [quotaConfig, setQuotaConfig] = useState(getQuotaConfig());
  const [isSavingQuota, setIsSavingQuota] = useState(false);
  const [isTestingWebhook, setIsTestingWebhook] = useState(false);
  const [testResult, setTestResult] = useState(null);
  const [alertHistory, setAlertHistory] = useState(getAlertHistory());
  const [testUserAlerting, setTestUserAlerting] = useState(null);
  const [viewDateMode, setViewDateMode] = useState('auto'); // 'auto' | 'all-recent'
  const [quotaVersion, setQuotaVersion] = useState(0);

  const loadUsers = async () => {
    setIsLoading(true);
    setErrorMessage('');
    try {
      const data = await listUsers();
      const userList = Array.isArray(data) ? data : (data?.users || []);
      setUsers(userList);
    } catch (err) {
      setErrorMessage(err.message || 'Failed to load user list.');
      setUsers([]);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      loadUsers();
      setIsAdding(false);
      setIsBulkUploading(false);
      setBulkFileName('');
      setBulkRows([]);
      setBulkParseError('');
      setEditingUserEmail(null);
      setSuccessMessage('');
      setErrorMessage('');
      setQuotaConfig(getQuotaConfig());
      setAlertHistory(getAlertHistory());
      setTestResult(null);
    }
  }, [isOpen]);

  // Evaluate quota usage across logs
  const quotaUsageData = useMemo(() => {
    // If today has 0 queries and viewDateMode is 'auto', evaluate on the most recent active date or today
    let refDate = new Date();
    if (viewDateMode === 'all-recent' && logs.length > 0) {
      const latestLog = logs[0];
      if (latestLog?.createdAt) {
        refDate = new Date(latestLog.createdAt);
      }
    }
    return evaluateTodayQuotaUsage(logs, quotaConfig, refDate, users);
  }, [logs, quotaConfig, viewDateMode, quotaVersion, users]);

  const quotaViolationsCount = useMemo(() => {
    return quotaUsageData.filter(u => u.isExceeded).length;
  }, [quotaUsageData]);

  const quotaNearLimitCount = useMemo(() => {
    return quotaUsageData.filter(u => !u.isExceeded && u.isNearLimit).length;
  }, [quotaUsageData]);

  if (!isOpen) return null;

  // -------------------------------------------------------------
  // USER PROVISIONING HANDLERS
  // -------------------------------------------------------------
  const handleAddUser = async (e) => {
    e.preventDefault();
    if (isSubmittingRef.current) return;
    isSubmittingRef.current = true;
    setIsSubmitting(true);
    setErrorMessage('');
    setSuccessMessage('');

    let cleanEmail = newEmail.trim().toLowerCase();
    if (!cleanEmail.includes('@')) {
      cleanEmail = `${cleanEmail}@techygeekhub.com`;
    }

    const domainErr = validateCompanyEmail(cleanEmail);
    if (domainErr) {
      setErrorMessage(domainErr);
      isSubmittingRef.current = false;
      setIsSubmitting(false);
      return;
    }

    if (!newFullName.trim()) {
      setErrorMessage('Full name is required.');
      isSubmittingRef.current = false;
      setIsSubmitting(false);
      return;
    }

    try {
      const newUser = await addUser({
        full_name: newFullName.trim(),
        email: cleanEmail,
        role: newRole,
        department: newDepartment,
      });

      const displayName = newUser?.full_name || newUser?.user?.full_name || newFullName.trim();
      setSuccessMessage(`✓ User ${displayName} (${cleanEmail}) has been provisioned as ${newRole.toUpperCase()}! Welcome email webhook triggered.`);
      setNewFullName('');
      setNewEmail('');
      setIsAdding(false);
      await loadUsers();
    } catch (err) {
      setErrorMessage(err.message || 'Failed to provision user.');
    } finally {
      setIsSubmitting(false);
      setTimeout(() => {
        isSubmittingRef.current = false;
      }, 1000);
    }
  };

  const handleRoleChange = async (targetUser, newRole) => {
    if (!newRole || targetUser.role === newRole) return;
    try {
      await updateUserRole(targetUser.email, newRole);
      setSuccessMessage(`✓ Role for ${targetUser.full_name} updated to ${newRole.toUpperCase()} & synced.`);
      await loadUsers();
    } catch (err) {
      setErrorMessage(err.message || 'Failed to update role.');
    }
  };

  const handleDeleteUser = async (targetUser) => {
    if (targetUser.email === currentUser?.email) {
      alert("You cannot delete your own admin account.");
      return;
    }

    if (!confirm(`Are you sure you want to remove ${targetUser.full_name} (${targetUser.email})? They will no longer be able to log in.`)) {
      return;
    }

    try {
      await deleteUser(targetUser.email);
      setSuccessMessage(`✓ Removed user ${targetUser.full_name} & synced directory.`);
      await loadUsers();
    } catch (err) {
      setErrorMessage(err.message || 'Failed to delete user.');
    }
  };

  const handleDeleteAllUsers = async () => {
    const removableCount = safeUsers.filter(u => u.email !== currentUser?.email).length;
    if (removableCount === 0) {
      setErrorMessage('No other employee accounts to delete.');
      return;
    }

    if (!confirm(`Are you sure you want to remove ALL ${removableCount} other employee account(s)? Only your current admin account (${currentUser?.email}) will remain, and the synced directory will be cleared.`)) {
      return;
    }

    setIsDeletingAll(true);
    setErrorMessage('');
    setSuccessMessage('');
    try {
      const res = await deleteAllUsers(currentUser?.email);
      setSuccessMessage(`✓ Removed ${res.deleted_count ?? removableCount} employee account(s) & cleared synced directory.`);
      setSelectedUserEmails([]);
      await loadUsers();
    } catch (err) {
      setErrorMessage(err.message || 'Failed to remove employee accounts.');
    } finally {
      setIsDeletingAll(false);
    }
  };

  const handleSyncUsers = async () => {
    setIsSyncingUsers(true);
    setErrorMessage('');
    setSuccessMessage('');
    try {
      const res = await syncUsers();
      setSuccessMessage(`✓ Directory synced (${res.count ?? safeUsers.length} active employee records).`);
    } catch (err) {
      setErrorMessage(err.message || 'Failed to sync directory.');
    } finally {
      setIsSyncingUsers(false);
    }
  };

  // -------------------------------------------------------------
  // BULK CSV UPLOAD HANDLERS
  // -------------------------------------------------------------
  const resetBulkUpload = () => {
    setBulkFileName('');
    setBulkRows([]);
    setBulkParseError('');
    if (bulkFileInputRef.current) {
      bulkFileInputRef.current.value = '';
    }
  };

  const handleBulkFile = async (file) => {
    if (!file) return;
    setBulkParseError('');
    setErrorMessage('');
    setSuccessMessage('');
    setBulkFileName(file.name);

    try {
      const text = await file.text();
      const { error, rows } = parseUsersCsv(text, safeUsers);
      if (error) {
        setBulkParseError(error);
        setBulkRows([]);
        return;
      }
      setBulkRows(rows);
    } catch (err) {
      setBulkParseError(err.message || 'Failed to read CSV file.');
      setBulkRows([]);
    }
  };

  const handleDownloadSampleCsv = () => {
    const blob = new Blob([SAMPLE_USERS_CSV], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', 'tgh_users_template.csv');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleBulkRowChange = (index, field, value) => {
    setBulkRows((prev) => {
      const updated = prev.map((row, idx) => (idx === index ? { ...row, [field]: value } : row));
      return revalidateBulkRows(updated, safeUsers);
    });
  };

  const handleRemoveBulkRow = (index) => {
    setBulkRows((prev) => {
      const updated = prev.filter((_, idx) => idx !== index);
      return revalidateBulkRows(updated, safeUsers);
    });
  };

  const handleStartEditUser = (targetUser) => {
    setEditingUserEmail(targetUser.email);
    setEditUserForm({
      full_name: targetUser.full_name || '',
      department: targetUser.department || 'Engineering & IT',
      role:
        targetUser.role === 'admin'
          ? 'admin'
          : targetUser.role === 'hr'
          ? 'hr'
          : targetUser.role === 'sales_marketing'
          ? 'sales_marketing'
          : 'technical',
    });
  };

  const handleSaveUserEdit = async (email) => {
    if (!editUserForm.full_name.trim()) {
      setErrorMessage('Employee full name is required.');
      return;
    }
    setIsSavingUserEdit(true);
    setErrorMessage('');
    setSuccessMessage('');
    try {
      await updateUser(email, editUserForm);
      setSuccessMessage(`✓ Updated details for ${editUserForm.full_name.trim()} (${email}).`);
      setEditingUserEmail(null);
      await loadUsers();
    } catch (err) {
      setErrorMessage(err.message || 'Failed to update user details.');
    } finally {
      setIsSavingUserEdit(false);
    }
  };

  const handleImportBulkUsers = async () => {
    const validRows = bulkRows.filter((r) => r.status === 'valid');
    if (validRows.length === 0 || isImportingBulk) return;

    setIsImportingBulk(true);
    setErrorMessage('');
    setSuccessMessage('');

    try {
      const res = await bulkAddUsers(validRows);
      const addedCount = res.added_count ?? res.added?.length ?? validRows.length;
      const skippedCount = res.skipped_count ?? res.skipped?.length ?? 0;
      const failedCount = res.failed_count ?? res.failed?.length ?? 0;

      const summaryParts = [`✓ Imported ${addedCount} user(s) into the database`];
      if (skippedCount > 0) summaryParts.push(`skipped ${skippedCount} duplicate(s)`);
      if (failedCount > 0) summaryParts.push(`${failedCount} failed`);
      setSuccessMessage(`${summaryParts.join(', ')}.`);

      resetBulkUpload();
      setIsBulkUploading(false);
      await loadUsers();
    } catch (err) {
      setErrorMessage(err.message || 'Failed to bulk import users.');
    } finally {
      setIsImportingBulk(false);
    }
  };

  // -------------------------------------------------------------
  // QUOTA & TEAMS ALERTING HANDLERS
  // -------------------------------------------------------------
  const handleSaveQuotaConfig = (e) => {
    e?.preventDefault();
    setIsSavingQuota(true);
    saveQuotaConfig(quotaConfig);
    setTimeout(() => {
      setIsSavingQuota(false);
      setSuccessMessage('✓ Daily quota limits and Microsoft Teams alert settings saved successfully!');
    }, 300);
  };

  const handleTestTeamsWebhook = async () => {
    setIsTestingWebhook(true);
    setTestResult(null);

    const sampleAlert = {
      employeeName: currentUser?.full_name || 'Hanish Thatikonda',
      employeeEmail: currentUser?.email || 'hanish.thatikonda@techygeekhub.com',
      department: 'Engineering & IT',
      todayQueries: 14,
      queryLimit: quotaConfig.dailyMessageLimit,
      queryPercentage: Math.round((14 / quotaConfig.dailyMessageLimit) * 100),
      todayTokens: 28650,
      tokenLimit: quotaConfig.dailyTokenLimit,
      tokenPercentage: Math.round((28650 / quotaConfig.dailyTokenLimit) * 100),
      exceededMetric: 'both',
      dateStr: new Date().toISOString().slice(0, 10),
    };

    try {
      const res = await dispatchTeamsQuotaAlert(sampleAlert, quotaConfig.teamsWebhookUrl);
      setTestResult({
        success: true,
        message: `Alert notification dispatched successfully to Microsoft Teams! (HTTP ${res.status})`,
        data: sampleAlert,
      });
      setAlertHistory(getAlertHistory());
    } catch (err) {
      setTestResult({
        success: false,
        message: `Failed to dispatch Teams notification: ${err.message}. Make sure your Teams alert webhook is active.`,
        data: sampleAlert,
      });
      setAlertHistory(getAlertHistory());
    } finally {
      setIsTestingWebhook(false);
    }
  };

  const handleSendManualAlert = async (emp) => {
    setTestUserAlerting(emp.name);
    try {
      await dispatchTeamsQuotaAlert({
        employeeName: emp.name,
        employeeEmail: emp.email,
        department: 'Engineering & IT',
        todayQueries: emp.todayQueries,
        queryLimit: emp.queryLimit,
        queryPercentage: emp.queryPercentage,
        todayTokens: emp.todayTokens,
        tokenLimit: emp.tokenLimit,
        tokenPercentage: emp.tokenPercentage,
        exceededMetric: emp.exceededMetric !== 'none' ? emp.exceededMetric : 'manual_test',
        dateStr: emp.dateStr,
      }, quotaConfig.teamsWebhookUrl);

      setSuccessMessage(`✓ Quota alert for ${emp.name} sent to Microsoft Teams!`);
      setAlertHistory(getAlertHistory());
    } catch (err) {
      setErrorMessage(`Failed to send alert for ${emp.name}: ${err.message}`);
    } finally {
      setTestUserAlerting(null);
    }
  };

  const handleResetUserQuota = async (emp, resetType = 'all') => {
    const empName = typeof emp === 'string' ? emp : emp?.name;
    const empEmail = typeof emp === 'string' ? '' : (emp?.email || '');
    if (!empName) return;

    await resetEmployeeQuota(empName, empEmail, resetType);
    setQuotaVersion(v => v + 1);
    setAlertHistory(getAlertHistory());

    const label = resetType === 'queries' ? 'Queries' : resetType === 'tokens' ? 'Tokens' : 'Quota';
    try {
      await dispatchTeamsQuotaResetNotification({
        employeeName: empName,
        employeeEmail: empEmail,
        department: emp?.department || 'Engineering & IT',
        queryLimit: quotaConfig.dailyMessageLimit,
        tokenLimit: quotaConfig.dailyTokenLimit,
        resetBy: currentUser?.full_name || currentUser?.email || 'Admin',
        dateStr: emp?.dateStr || new Date().toISOString().slice(0, 10),
      }, quotaConfig.teamsWebhookUrl);

      setSuccessMessage(`✓ ${label} for ${empName} reset to 0 and Teams notification sent to ${empEmail || empName}.`);
    } catch (err) {
      setSuccessMessage(`✓ ${label} for ${empName} reset to 0 (Teams notification failed: ${err.message}).`);
    } finally {
      setAlertHistory(getAlertHistory());
    }
  };

  const handleResetAllQuotas = () => {
    if (!confirm('Are you sure you want to reset all employee quotas for today? All usage counters will restart from 0.')) {
      return;
    }
    resetAllEmployeeQuotas();
    setQuotaVersion(v => v + 1);
    setSuccessMessage('✓ All employee quotas have been reset to 0 for today.');
    setAlertHistory(getAlertHistory());
  };

  const safeUsers = Array.isArray(users) ? users : [];

  const filteredUsers = safeUsers.filter(u => 
    (u.full_name || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
    (u.email || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
    (u.department || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
    (u.role || '').toLowerCase().includes(searchTerm.toLowerCase())
  );

  const selectableFilteredUsers = filteredUsers.filter((u) => u.email !== currentUser?.email);
  const allFilteredSelected =
    selectableFilteredUsers.length > 0 &&
    selectableFilteredUsers.every((u) => selectedUserEmails.includes(u.email));

  const toggleSelectAllUsers = () => {
    if (allFilteredSelected) {
      const visibleSet = new Set(selectableFilteredUsers.map((u) => u.email));
      setSelectedUserEmails((prev) => prev.filter((em) => !visibleSet.has(em)));
    } else {
      setSelectedUserEmails((prev) => {
        const merged = new Set(prev);
        selectableFilteredUsers.forEach((u) => merged.add(u.email));
        return Array.from(merged);
      });
    }
  };

  const toggleSelectUser = (email) => {
    setSelectedUserEmails((prev) =>
      prev.includes(email) ? prev.filter((e) => e !== email) : [...prev, email]
    );
  };

  const handleDeleteSelectedUsers = async () => {
    const targets = selectedUserEmails.filter((em) => em && em !== currentUser?.email);
    if (targets.length === 0) return;
    if (!confirm(`Are you sure you want to remove the ${targets.length} selected user(s)?`)) {
      return;
    }

    setIsDeletingSelected(true);
    setErrorMessage('');
    setSuccessMessage('');
    try {
      let deletedCount = 0;
      for (const email of targets) {
        await deleteUser(email);
        deletedCount += 1;
      }
      setSelectedUserEmails([]);
      setSuccessMessage(`✓ Removed ${deletedCount} selected employee account(s).`);
      await loadUsers();
    } catch (err) {
      setErrorMessage(err.message || 'Failed to delete some selected users.');
      await loadUsers();
    } finally {
      setIsDeletingSelected(false);
    }
  };

  const adminCount = safeUsers.filter(u => u.role === 'admin').length;
  const hrCount = safeUsers.filter(u => u.role === 'hr').length;
  const technicalCount = safeUsers.filter(u => u.role !== 'admin' && u.role !== 'hr').length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-950/80 backdrop-blur-md animate-fadeIn">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl w-full max-w-7xl h-[94vh] shadow-2xl flex flex-col overflow-hidden font-sans">
        
        {/* Modal Header */}
        <div className="shrink-0 px-6 py-4 sm:px-8 sm:py-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-slate-50/50 dark:bg-slate-950/40">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-indigo-600 to-blue-600 flex items-center justify-center text-white shadow-lg shadow-indigo-500/20">
              <Shield className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white">
                  TGH Executive Admin Portal
                </h3>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20">
                  Admin Only
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Manage user access, role assignments, daily quotas, and proactive Microsoft Teams breach alerts
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="shrink-0 px-4 sm:px-8 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center gap-4 sm:gap-6 text-xs font-semibold overflow-x-auto whitespace-nowrap">
          <button
            type="button"
            onClick={() => setActiveTab('users')}
            className={`py-3.5 border-b-2 flex items-center gap-2 transition-colors cursor-pointer ${
              activeTab === 'users'
                ? 'border-blue-600 text-blue-600 dark:text-blue-400 font-bold'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            <Users className="w-4 h-4" />
            <span>User Directory & Roles</span>
            <span className="px-2 py-0.5 rounded-full text-[10px] bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-mono">
              {safeUsers.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('quotas')}
            className={`py-3.5 border-b-2 flex items-center gap-2 transition-colors cursor-pointer ${
              activeTab === 'quotas'
                ? 'border-amber-500 text-amber-600 dark:text-amber-400 font-bold'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            <Zap className="w-4 h-4 text-amber-500" />
            <span>Daily Quotas & Teams Alerts</span>
            {quotaViolationsCount > 0 ? (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-500 text-white animate-pulse">
                {quotaViolationsCount} Exceeded
              </span>
            ) : quotaNearLimitCount > 0 ? (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500 text-white">
                {quotaNearLimitCount} Near Limit
              </span>
            ) : (
              <span className="px-2 py-0.5 rounded-full text-[10px] bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-mono">
                Active
              </span>
            )}
          </button>
        </div>

        {/* Notices */}
        {errorMessage && (
          <div className="shrink-0 mx-6 mt-4 p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/20 flex items-start gap-3 text-rose-600 dark:text-rose-400 text-xs animate-fadeIn">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <div className="flex-1 font-medium">{errorMessage}</div>
            <button onClick={() => setErrorMessage('')} className="text-slate-400 hover:text-slate-600">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {successMessage && (
          <div className="shrink-0 mx-6 mt-4 p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex items-start gap-3 text-emerald-600 dark:text-emerald-400 text-xs animate-fadeIn">
            <Check className="w-4 h-4 shrink-0 mt-0.5" />
            <div className="flex-1 font-medium">{successMessage}</div>
            <button onClick={() => setSuccessMessage('')} className="text-slate-400 hover:text-slate-600">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* ------------------------------------------------------------- */}
        {/* TAB 1: USERS DIRECTORY & ROLES */}
        {/* ------------------------------------------------------------- */}
        {activeTab === 'users' && (
          <div className="p-5 sm:p-6 flex-1 min-h-0 overflow-y-auto space-y-5">
            
            {/* Top Summary Stats Bar */}
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center font-bold">
                  {safeUsers.length}
                </div>
                <div>
                  <div className="text-[11px] text-slate-400 font-medium">Total Provisioned</div>
                  <div className="text-sm font-bold text-slate-800 dark:text-white">Corporate Accounts</div>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-purple-500/10 text-purple-600 dark:text-purple-400 flex items-center justify-center">
                  <Crown className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-[11px] text-slate-400 font-medium">Full Analytics & Admin</div>
                  <div className="text-sm font-bold text-slate-800 dark:text-white">{adminCount} Admins</div>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                  <Shield className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-[11px] text-slate-400 font-medium">Org Analytics & JIRA</div>
                  <div className="text-sm font-bold text-slate-800 dark:text-white">{hrCount} HR</div>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                  <Code2 className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-[11px] text-slate-400 font-medium">Personal Scope Only</div>
                  <div className="text-sm font-bold text-slate-800 dark:text-white">{technicalCount} Technical Staff</div>
                </div>
              </div>
            </div>

            {/* Action Row: Search & Add User Button */}
            <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
              <div className="relative w-full sm:w-80">
                <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                <input
                  type="text"
                  placeholder="Search employees by name, email, role..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full pl-10 pr-4 py-2 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto justify-end">
                <button
                  type="button"
                  onClick={loadUsers}
                  className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  title="Refresh list"
                >
                  <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
                </button>

                <button
                  type="button"
                  disabled={isSyncingUsers || isLoading}
                  onClick={handleSyncUsers}
                  className="px-3 py-2 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors flex items-center gap-1.5 cursor-pointer"
                  title="Sync all employee records to connected directory"
                >
                  <Send className={`w-3.5 h-3.5 text-blue-500 ${isSyncingUsers ? 'animate-pulse' : ''}`} />
                  <span>{isSyncingUsers ? 'Syncing...' : 'Sync Directory'}</span>
                </button>

                {selectedUserEmails.length > 0 && (
                  <button
                    type="button"
                    disabled={isDeletingSelected || isLoading}
                    onClick={handleDeleteSelectedUsers}
                    className="px-3 py-2 rounded-xl text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white disabled:opacity-50 transition-colors flex items-center gap-1.5 cursor-pointer shadow-sm"
                    title="Delete selected employee accounts"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{isDeletingSelected ? 'Deleting...' : `Delete Selected (${selectedUserEmails.length})`}</span>
                  </button>
                )}

                {safeUsers.some(u => u.email !== currentUser?.email) && (
                  <button
                    type="button"
                    disabled={isDeletingAll || isLoading}
                    onClick={handleDeleteAllUsers}
                    className="px-3 py-2 rounded-xl text-xs font-semibold border border-rose-200 dark:border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 disabled:opacity-50 transition-colors flex items-center gap-1.5 cursor-pointer"
                    title="Delete all employee accounts except your admin account"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{isDeletingAll ? 'Removing...' : 'Delete All'}</span>
                  </button>
                )}
                
                <button
                  type="button"
                  onClick={() => {
                    const next = !isBulkUploading;
                    setIsBulkUploading(next);
                    if (next) setIsAdding(false);
                  }}
                  className="px-3.5 py-2 rounded-xl text-xs font-semibold border border-indigo-200 dark:border-indigo-500/30 text-indigo-700 dark:text-indigo-300 bg-indigo-50/70 dark:bg-indigo-500/10 hover:bg-indigo-100 dark:hover:bg-indigo-500/20 transition-colors flex items-center gap-1.5 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{isBulkUploading ? 'Close CSV Upload' : 'Bulk Upload CSV'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const next = !isAdding;
                    setIsAdding(next);
                    if (next) setIsBulkUploading(false);
                  }}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-blue-600 hover:bg-blue-500 active:scale-95 transition-all shadow-md shadow-blue-500/20 flex items-center gap-1.5 cursor-pointer"
                >
                  <UserPlus className="w-4 h-4" />
                  <span>{isAdding ? 'Cancel Provisioning' : 'Provision New User'}</span>
                </button>
              </div>
            </div>

            {/* Collapsible Bulk CSV Upload Panel */}
            {isBulkUploading && (
              <div className="p-5 rounded-2xl bg-indigo-50/50 dark:bg-slate-800/50 border border-indigo-200/80 dark:border-slate-700/80 space-y-4 animate-fadeIn">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-indigo-100 dark:border-slate-700 pb-3">
                  <div>
                    <h4 className="text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400 flex items-center gap-2">
                      <FileSpreadsheet className="w-4 h-4" />
                      Bulk Upload Users via CSV
                    </h4>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                      Expected columns: <span className="font-semibold text-slate-700 dark:text-slate-200">Full Name *</span>, <span className="font-semibold text-slate-700 dark:text-slate-200">Corporate Email *</span>, <span className="font-semibold text-slate-700 dark:text-slate-200">Department</span>, <span className="font-semibold text-slate-700 dark:text-slate-200">Role</span> (<code className="font-mono">technical</code>, <code className="font-mono">hr</code>, or <code className="font-mono">admin</code>)
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleDownloadSampleCsv}
                    className="px-3 py-1.5 rounded-xl text-[11px] font-semibold border border-indigo-200 dark:border-indigo-500/30 text-indigo-700 dark:text-indigo-300 bg-white dark:bg-slate-900 hover:bg-indigo-50 dark:hover:bg-slate-800 transition-colors flex items-center gap-1.5 self-start sm:self-auto cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download Sample CSV</span>
                  </button>
                </div>

                {/* File Drop Zone */}
                <div
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    const droppedFile = e.dataTransfer?.files?.[0];
                    if (droppedFile) handleBulkFile(droppedFile);
                  }}
                  className="p-4 rounded-xl border-2 border-dashed border-indigo-200 dark:border-slate-700 bg-white/80 dark:bg-slate-950/60 flex flex-col sm:flex-row items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 text-xs text-slate-600 dark:text-slate-300">
                    <div className="w-9 h-9 rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                      <Upload className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="font-semibold text-slate-800 dark:text-white">
                        {bulkFileName ? `Selected: ${bulkFileName}` : 'Choose a CSV file or drag & drop it here'}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        Only @techygeekhub.com corporate emails are accepted. Duplicates are automatically skipped.
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <input
                      ref={bulkFileInputRef}
                      type="file"
                      accept=".csv,text/csv"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) handleBulkFile(file);
                      }}
                      className="hidden"
                    />
                    {bulkFileName && (
                      <button
                        type="button"
                        onClick={resetBulkUpload}
                        className="px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                      >
                        Clear
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => bulkFileInputRef.current?.click()}
                      className="px-3.5 py-1.5 rounded-xl text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-500 transition-colors cursor-pointer"
                    >
                      {bulkFileName ? 'Choose Another File' : 'Select CSV File'}
                    </button>
                  </div>
                </div>

                {bulkParseError && (
                  <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-xs text-rose-600 dark:text-rose-400 flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{bulkParseError}</span>
                  </div>
                )}

                {/* Parsed CSV Preview */}
                {bulkRows.length > 0 && (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
                      <span className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-900 text-slate-700 dark:text-slate-300">
                        Total: {bulkRows.length}
                      </span>
                      <span className="px-2.5 py-1 rounded-lg bg-emerald-500/10 text-emerald-700 dark:text-emerald-400">
                        Ready: {bulkRows.filter((r) => r.status === 'valid').length}
                      </span>
                      <span className="px-2.5 py-1 rounded-lg bg-amber-500/10 text-amber-700 dark:text-amber-400">
                        Duplicates: {bulkRows.filter((r) => r.status === 'duplicate').length}
                      </span>
                      <span className="px-2.5 py-1 rounded-lg bg-rose-500/10 text-rose-700 dark:text-rose-400">
                        Invalid: {bulkRows.filter((r) => r.status === 'invalid').length}
                      </span>
                    </div>

                    <div className="max-h-56 overflow-y-auto border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-950/60">
                      <table className="w-full text-left text-[11px] border-collapse">
                        <thead className="sticky top-0 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 uppercase text-[10px]">
                          <tr>
                            <th className="py-2 px-3">Row</th>
                            <th className="py-2 px-3">Full Name</th>
                            <th className="py-2 px-3">Corporate Email</th>
                            <th className="py-2 px-3">Department</th>
                            <th className="py-2 px-3">Role</th>
                            <th className="py-2 px-3">Status</th>
                            <th className="py-2 px-3 text-right">Remove</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                          {bulkRows.map((row, index) => (
                            <tr key={`${row.rowNumber}-${index}`}>
                              <td className="py-1.5 px-3 font-mono text-slate-400">{row.rowNumber}</td>
                              <td className="py-1.5 px-2">
                                <input
                                  type="text"
                                  value={row.full_name}
                                  onChange={(e) => handleBulkRowChange(index, 'full_name', e.target.value)}
                                  placeholder="Full Name"
                                  className="w-full min-w-[130px] px-2 py-1 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                                />
                              </td>
                              <td className="py-1.5 px-2">
                                <input
                                  type="text"
                                  value={row.email}
                                  onChange={(e) => handleBulkRowChange(index, 'email', e.target.value)}
                                  placeholder="user@techygeekhub.com"
                                  className="w-full min-w-[165px] px-2 py-1 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] font-mono text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                                />
                              </td>
                              <td className="py-1.5 px-2">
                                <input
                                  type="text"
                                  value={row.department}
                                  onChange={(e) => handleBulkRowChange(index, 'department', e.target.value)}
                                  placeholder="Engineering & IT"
                                  className="w-full min-w-[120px] px-2 py-1 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                                />
                              </td>
                              <td className="py-1.5 px-2">
                                <select
                                  value={row.role}
                                  onChange={(e) => handleBulkRowChange(index, 'role', e.target.value)}
                                  className={`px-2 py-1 rounded-lg border text-[11px] font-bold focus:outline-none focus:ring-1 focus:ring-indigo-500 cursor-pointer ${
                                    row.role === 'admin'
                                      ? 'bg-purple-500/10 text-purple-700 dark:text-purple-300 border-purple-500/30'
                                      : row.role === 'hr'
                                      ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                                      : 'bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/30'
                                  }`}
                                >
                                  <option value="technical" className="bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100">Technical</option>
                                  <option value="sales_marketing" className="bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100">Sales &amp; Marketing</option>
                                  <option value="hr" className="bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100">HR</option>
                                  <option value="admin" className="bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100">Admin</option>
                                </select>
                              </td>
                              <td className="py-1.5 px-3">
                                {row.status === 'valid' ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 font-semibold whitespace-nowrap">
                                    <Check className="w-3 h-3" /> Ready
                                  </span>
                                ) : row.status === 'duplicate' ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-700 dark:text-amber-400 font-semibold whitespace-nowrap" title={row.reason}>
                                    Skip: {row.reason}
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-500/10 text-rose-700 dark:text-rose-400 font-semibold whitespace-nowrap" title={row.reason}>
                                    Invalid: {row.reason}
                                  </span>
                                )}
                              </td>
                              <td className="py-1.5 px-3 text-right">
                                <button
                                  type="button"
                                  onClick={() => handleRemoveBulkRow(index)}
                                  className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-500/10 transition-colors cursor-pointer"
                                  title="Remove row from import"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                <div className="flex justify-end gap-2 pt-2 border-t border-indigo-100 dark:border-slate-700">
                  <button
                    type="button"
                    onClick={() => {
                      resetBulkUpload();
                      setIsBulkUploading(false);
                    }}
                    className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={isImportingBulk || bulkRows.filter((r) => r.status === 'valid').length === 0}
                    onClick={handleImportBulkUsers}
                    className="px-5 py-2 rounded-xl text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 transition-all flex items-center gap-1.5 shadow-sm cursor-pointer"
                  >
                    {isImportingBulk ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Importing...</span>
                      </>
                    ) : (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>Import {bulkRows.filter((r) => r.status === 'valid').length} Valid User(s)</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}

            {/* Collapsible Provisioning Form */}
            {isAdding && (
              <form onSubmit={handleAddUser} className="p-5 rounded-2xl bg-blue-50/50 dark:bg-slate-800/50 border border-blue-200/80 dark:border-slate-700/80 space-y-4 animate-fadeIn">
                <div className="flex items-center justify-between border-b border-blue-100 dark:border-slate-700 pb-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400 flex items-center gap-2">
                    <UserPlus className="w-4 h-4" />
                    Provision Corporate Access
                  </h4>
                  <span className="text-[11px] text-slate-400">
                    New users authenticate with a 6-digit OTP sent to their corporate email
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      Full Name *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Cherukuri Bala Rama Krishna"
                      value={newFullName}
                      onChange={(e) => setNewFullName(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      Corporate Email *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="cbala@techygeekhub.com"
                      value={newEmail}
                      onChange={(e) => setNewEmail(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/30 font-mono"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      Department
                    </label>
                    <input
                      type="text"
                      placeholder="Engineering & IT"
                      value={newDepartment}
                      onChange={(e) => setNewDepartment(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      Role Access Scope
                    </label>
                    <select
                      value={newRole}
                      onChange={(e) => setNewRole(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                    >
                      <option value="technical">Technical (Personal Scope Only)</option>
                      <option value="sales_marketing">Sales &amp; Marketing (Personal Scope Only)</option>
                      <option value="hr">HR (Org Analytics & JIRA Tickets)</option>
                      <option value="admin">Admin (Full Organization Telemetry)</option>
                    </select>
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-2 border-t border-blue-100 dark:border-slate-700">
                  <button
                    type="button"
                    onClick={() => setIsAdding(false)}
                    className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800 transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="px-5 py-2 rounded-xl text-xs font-bold text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-50 transition-all flex items-center gap-1.5 shadow-sm"
                  >
                    {isSubmitting ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Provisioning...</span>
                      </>
                    ) : (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>Confirm & Save User</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            )}

            {/* Provisioned Users Table */}
            <div className="border border-slate-200 dark:border-slate-800 rounded-2xl overflow-x-auto bg-white dark:bg-slate-950/40">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-950/80 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 uppercase tracking-wider text-[10px]">
                    <th className="py-3 pl-3 pr-1.5 w-8">
                      <input
                        type="checkbox"
                        checked={allFilteredSelected}
                        onChange={toggleSelectAllUsers}
                        disabled={selectableFilteredUsers.length === 0}
                        aria-label="Select all users"
                        className="w-3.5 h-3.5 rounded border-slate-300 dark:border-slate-700 accent-rose-600 cursor-pointer disabled:opacity-40"
                      />
                    </th>
                    <th className="py-3 px-3 font-bold">Employee Name</th>
                    <th className="py-3 px-3 font-bold">Corporate Email</th>
                    <th className="py-3 px-3 font-bold">Department</th>
                    <th className="py-3 px-3 font-bold">Role Assignment</th>
                    <th className="py-3 px-3 font-bold whitespace-nowrap">Last Activity</th>
                    <th className="py-3 px-3 font-bold text-right whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                  {isLoading ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-slate-400">
                        <div className="flex items-center justify-center gap-2">
                          <Loader2 className="w-4 h-4 animate-spin text-blue-500" />
                          <span>Loading user directory...</span>
                        </div>
                      </td>
                    </tr>
                  ) : filteredUsers.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-slate-400">
                        No matching users found in the directory.
                      </td>
                    </tr>
                  ) : (
                    filteredUsers.map((u) => {
                      const isUserAdmin = u.role === 'admin';
                      const isSelf = u.email === currentUser?.email;
                      const isEditingRow = editingUserEmail === u.email;

                      return (
                        <tr key={u.email} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition-colors">
                          <td className="py-3 pl-4 pr-2 w-9">
                            <input
                              type="checkbox"
                              checked={selectedUserEmails.includes(u.email)}
                              onChange={() => toggleSelectUser(u.email)}
                              disabled={isSelf}
                              aria-label={`Select ${u.email}`}
                              className="w-3.5 h-3.5 rounded border-slate-300 dark:border-slate-700 accent-rose-600 cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                            />
                          </td>
                          <td className="py-3 px-4 font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                            <div className={`w-7 h-7 rounded-lg flex items-center justify-center font-bold text-xs shrink-0 ${
                              isUserAdmin 
                                ? 'bg-purple-500/15 text-purple-600 dark:text-purple-400' 
                                : 'bg-blue-500/15 text-blue-600 dark:text-blue-400'
                            }`}>
                              {((isEditingRow ? editUserForm.full_name : u.full_name) || 'U')[0].toUpperCase()}
                            </div>
                            {isEditingRow ? (
                              <input
                                type="text"
                                value={editUserForm.full_name}
                                onChange={(e) => setEditUserForm((prev) => ({ ...prev, full_name: e.target.value }))}
                                className="w-full min-w-[140px] px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-blue-400 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                              />
                            ) : (
                              <>
                                <span>{u.full_name}</span>
                                {isSelf && (
                                  <span className="px-1.5 py-0.2 rounded text-[9px] font-bold bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                                    You
                                  </span>
                                )}
                              </>
                            )}
                          </td>
                          <td className="py-3 px-4 font-mono text-slate-600 dark:text-slate-300">
                            {u.email}
                          </td>
                          <td className="py-3 px-4 text-slate-500 dark:text-slate-400">
                            {isEditingRow ? (
                              <input
                                type="text"
                                value={editUserForm.department}
                                onChange={(e) => setEditUserForm((prev) => ({ ...prev, department: e.target.value }))}
                                className="w-full min-w-[120px] px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-blue-400 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                              />
                            ) : (
                              u.department || 'Engineering & IT'
                            )}
                          </td>
                          <td className="py-3 px-4">
                            <div className="relative inline-flex items-center">
                              <select
                                value={isEditingRow ? editUserForm.role : (u.role || 'technical')}
                                onChange={(e) => {
                                  if (isEditingRow) {
                                    setEditUserForm((prev) => ({ ...prev, role: e.target.value }));
                                  } else {
                                    handleRoleChange(u, e.target.value);
                                  }
                                }}
                                className={`text-[11px] font-bold rounded-xl pl-2.5 pr-7 py-1.5 border appearance-none cursor-pointer transition-all shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 ${
                                  (isEditingRow ? editUserForm.role === 'admin' : isUserAdmin)
                                    ? 'bg-purple-500/10 text-purple-600 dark:text-purple-400 border-purple-500/30 hover:border-purple-500/50'
                                    : (isEditingRow ? editUserForm.role === 'hr' : u.role === 'hr')
                                    ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30 hover:border-emerald-500/50'
                                    : 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/30 hover:border-blue-500/50'
                                }`}
                              >
                                <option value="technical" className="bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 font-semibold">
                                  Technical (Personal Scope)
                                </option>
                                <option value="sales_marketing" className="bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 font-semibold">
                                  Sales &amp; Marketing (Personal Scope)
                                </option>
                                <option value="hr" className="bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 font-semibold">
                                  HR (Analytics & JIRA)
                                </option>
                                <option value="admin" className="bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 font-semibold">
                                  Admin (Full Access)
                                </option>
                              </select>
                              <ChevronDown className="w-3.5 h-3.5 absolute right-2 pointer-events-none text-slate-400" />
                            </div>
                          </td>
                          <td className="py-3 px-4 text-[11px] text-slate-400">
                            {u.last_login ? new Date(u.last_login).toLocaleDateString() : 'Never logged in'}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <div className="inline-flex items-center gap-1">
                              {isEditingRow ? (
                                <>
                                  <button
                                    type="button"
                                    disabled={isSavingUserEdit}
                                    onClick={() => handleSaveUserEdit(u.email)}
                                    className="p-1.5 rounded-lg text-emerald-600 hover:bg-emerald-500/10 transition-colors cursor-pointer disabled:opacity-40"
                                    title="Save changes"
                                  >
                                    {isSavingUserEdit ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isSavingUserEdit}
                                    onClick={() => setEditingUserEmail(null)}
                                    className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                                    title="Cancel edit"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                </>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handleStartEditUser(u)}
                                    className="p-1.5 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-500/10 transition-colors cursor-pointer"
                                    title="Edit user details"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isSelf}
                                    onClick={() => handleDeleteUser(u)}
                                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-500/10 transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                                    title={isSelf ? 'Cannot delete yourself' : 'Remove user'}
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </>
                              )}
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
        )}

        {/* ------------------------------------------------------------- */}
        {/* TAB 2: DAILY QUOTAS & TEAMS ALERTS */}
        {/* ------------------------------------------------------------- */}
        {activeTab === 'quotas' && (
          <div className="p-5 sm:p-6 flex-1 min-h-0 overflow-y-auto space-y-5">
            
            {/* 1. Threshold Configuration Form */}
            <form onSubmit={handleSaveQuotaConfig} noValidate className="p-5 rounded-2xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 space-y-5">
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
                <div className="flex items-center gap-2">
                  <Sliders className="w-4 h-4 text-amber-500" />
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-900 dark:text-white">
                    Daily Quota Thresholds
                  </h4>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 px-2.5 py-1 rounded-full border border-emerald-500/20 flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                    <span>Proactive Teams Alerting Active</span>
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                
                {/* 1. Daily Message Limit */}
                <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2.5 shadow-xs">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                      <MessageSquare className="w-3.5 h-3.5 text-blue-500" />
                      <span>Daily Messages</span>
                    </label>
                    <span className="text-[11px] text-slate-400 font-mono">queries/day</span>
                  </div>
                  
                  {/* Stepper with click arrows and number input */}
                  <div className="flex items-center rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 overflow-hidden focus-within:ring-2 focus-within:ring-blue-500/30">
                    <input
                      type="number"
                      min="1"
                      step="any"
                      required
                      value={quotaConfig.dailyMessageLimit}
                      onChange={(e) => {
                        const val = parseInt(e.target.value, 10);
                        setQuotaConfig({ ...quotaConfig, dailyMessageLimit: isNaN(val) ? '' : Math.max(1, val) });
                      }}
                      className="w-full py-2 px-3 text-center font-mono text-xl font-black text-slate-900 dark:text-white bg-transparent focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                    />
                    <div className="flex flex-col border-l border-slate-200 dark:border-slate-800 w-10 shrink-0 self-stretch">
                      <button
                        type="button"
                        onClick={() => setQuotaConfig(prev => ({ ...prev, dailyMessageLimit: (Number(prev.dailyMessageLimit) || 0) + 1 }))}
                        className="flex-1 flex items-center justify-center bg-slate-100 hover:bg-blue-100 dark:bg-slate-800 dark:hover:bg-blue-900/40 text-slate-700 hover:text-blue-600 dark:text-slate-300 transition-colors border-b border-slate-200 dark:border-slate-800 cursor-pointer active:scale-95"
                        title="Increase limit (▲)"
                      >
                        <ChevronUp className="w-3.5 h-3.5 stroke-[2.5]" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setQuotaConfig(prev => ({ ...prev, dailyMessageLimit: Math.max(1, (Number(prev.dailyMessageLimit) || 1) - 1) }))}
                        className="flex-1 flex items-center justify-center bg-slate-100 hover:bg-blue-100 dark:bg-slate-800 dark:hover:bg-blue-900/40 text-slate-700 hover:text-blue-600 dark:text-slate-300 transition-colors cursor-pointer active:scale-95"
                        title="Decrease limit (▼)"
                      >
                        <ChevronDown className="w-3.5 h-3.5 stroke-[2.5]" />
                      </button>
                    </div>
                  </div>
                </div>

                {/* 2. Daily Token Limit */}
                <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2.5 shadow-xs">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                      <Zap className="w-3.5 h-3.5 text-amber-500" />
                      <span>Daily Tokens</span>
                    </label>
                    <span className="text-[11px] text-slate-400 font-mono">tokens/day</span>
                  </div>

                  {/* Stepper with click arrows and token input */}
                  <div className="flex items-center rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 overflow-hidden focus-within:ring-2 focus-within:ring-amber-500/30">
                    <input
                      type="number"
                      min="1"
                      step="any"
                      required
                      value={quotaConfig.dailyTokenLimit}
                      onChange={(e) => {
                        const val = parseInt(e.target.value, 10);
                        setQuotaConfig({ ...quotaConfig, dailyTokenLimit: isNaN(val) ? '' : Math.max(1, val) });
                      }}
                      className="w-full py-2 px-3 text-center font-mono text-xl font-black text-slate-900 dark:text-white bg-transparent focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                    />
                    <div className="flex flex-col border-l border-slate-200 dark:border-slate-800 w-10 shrink-0 self-stretch">
                      <button
                        type="button"
                        onClick={() => setQuotaConfig(prev => ({ ...prev, dailyTokenLimit: (Number(prev.dailyTokenLimit) || 0) + 1000 }))}
                        className="flex-1 flex items-center justify-center bg-slate-100 hover:bg-amber-100 dark:bg-slate-800 dark:hover:bg-amber-900/40 text-slate-700 hover:text-amber-600 dark:text-slate-300 transition-colors border-b border-slate-200 dark:border-slate-800 cursor-pointer active:scale-95"
                        title="Increase by 1,000 tokens (▲)"
                      >
                        <ChevronUp className="w-3.5 h-3.5 stroke-[2.5]" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setQuotaConfig(prev => ({ ...prev, dailyTokenLimit: Math.max(500, (Number(prev.dailyTokenLimit) || 1000) - 1000) }))}
                        className="flex-1 flex items-center justify-center bg-slate-100 hover:bg-amber-100 dark:bg-slate-800 dark:hover:bg-amber-900/40 text-slate-700 hover:text-amber-600 dark:text-slate-300 transition-colors cursor-pointer active:scale-95"
                        title="Decrease by 1,000 tokens (▼)"
                      >
                        <ChevronDown className="w-3.5 h-3.5 stroke-[2.5]" />
                      </button>
                    </div>
                  </div>
                </div>

                {/* 3. Alert Repeat Frequency / Cooldown */}
                <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2.5 shadow-xs">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-purple-500" />
                      <span>Teams Alert Frequency</span>
                    </label>
                    <span className="text-[11px] text-slate-400 font-mono">cooldown</span>
                  </div>

                  <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 overflow-hidden focus-within:ring-2 focus-within:ring-purple-500/30">
                    <select
                      value={quotaConfig.alertIntervalHours || 6}
                      onChange={(e) => setQuotaConfig({ ...quotaConfig, alertIntervalHours: parseInt(e.target.value, 10) || 6 })}
                      className="w-full py-2.5 px-3 text-center font-mono text-sm font-bold text-slate-900 dark:text-white bg-transparent focus:outline-none cursor-pointer"
                    >
                      <option value={1} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">Every 1 Hour</option>
                      <option value={6} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">Every 6 Hours (Recommended)</option>
                      <option value={12} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">Every 12 Hours</option>
                      <option value={24} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">Every 24 Hours</option>
                    </select>
                  </div>
                </div>

              </div>

              {/* Action Buttons for Settings */}
              <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
                <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                  <span>Proactive monitoring runs automatically on every live query sync</span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={isTestingWebhook}
                    onClick={handleTestTeamsWebhook}
                    className="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-300 bg-slate-200/80 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {isTestingWebhook ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Sending to Teams...</span>
                      </>
                    ) : (
                      <>
                        <Send className="w-3.5 h-3.5 text-blue-500" />
                        <span>Test Teams Alert</span>
                      </>
                    )}
                  </button>

                  <button
                    type="submit"
                    disabled={isSavingQuota}
                    className="px-5 py-2 rounded-xl text-xs font-bold text-white bg-blue-600 hover:bg-blue-500 active:scale-95 transition-all shadow-md shadow-blue-500/20 flex items-center gap-1.5 cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Save Quota Settings</span>
                  </button>
                </div>
              </div>

              {/* Webhook Test Result Notice */}
              {testResult && (
                <div className={`p-3.5 rounded-xl border text-xs animate-fadeIn ${
                  testResult.success 
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300' 
                    : 'bg-amber-500/10 border-amber-500/30 text-amber-800 dark:text-amber-300'
                }`}>
                  <div className="font-bold flex items-center gap-1.5 mb-1">
                    {testResult.success ? <CheckCircle2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
                    <span>{testResult.success ? 'Teams Alert Dispatched' : 'Notice on Teams Webhook'}</span>
                  </div>
                  <p>{testResult.message}</p>
                </div>
              )}
            </form>

            {/* 2. Today's Active Employee Quota Consumption Monitor */}
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-900 dark:text-white flex items-center gap-2">
                    <Zap className="w-4 h-4 text-amber-500" />
                    <span>Active Employee Quota Telemetry</span>
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Real-time tracking of employee queries and tokens consumed vs daily allocated limits
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleResetAllQuotas}
                    className="px-2.5 py-1 rounded-xl text-[11px] font-semibold text-amber-600 dark:text-amber-400 hover:bg-amber-500/10 border border-amber-500/30 hover:border-amber-500/50 transition-colors inline-flex items-center gap-1 cursor-pointer"
                    title="Reset all employees' quota consumption for today to 0"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Reset All Today</span>
                  </button>

                  <div className="inline-flex rounded-xl p-0.5 bg-slate-100 dark:bg-slate-800 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setViewDateMode('auto')}
                      className={`px-2.5 py-1 rounded-lg font-medium transition-colors ${
                        viewDateMode === 'auto' 
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-bold shadow-xs' 
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      Today
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewDateMode('all-recent')}
                      className={`px-2.5 py-1 rounded-lg font-medium transition-colors ${
                        viewDateMode === 'all-recent' 
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-bold shadow-xs' 
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      Recent Active Window
                    </button>
                  </div>
                </div>
              </div>

              <div className="border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden bg-white dark:bg-slate-950/40">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-950/80 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 uppercase tracking-wider text-[10px]">
                      <th className="py-3 px-4 font-bold">Employee</th>
                      <th className="py-3 px-4 font-bold">Daily Messages (Limit: {quotaConfig.dailyMessageLimit})</th>
                      <th className="py-3 px-4 font-bold">
                        <span className="inline-flex items-center gap-1.5 text-amber-600 dark:text-amber-400">
                          <Zap className="w-3.5 h-3.5 fill-current" />
                          <span>Gemini Tokens (Limit: {quotaConfig.dailyTokenLimit.toLocaleString()})</span>
                        </span>
                      </th>
                      <th className="py-3 px-4 font-bold">Status</th>
                      <th className="py-3 px-4 font-bold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                    {quotaUsageData.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-8 text-center text-slate-400">
                          No query activity recorded for this period. Try switching to "Recent Active Window" above to test active employee records.
                        </td>
                      </tr>
                    ) : (
                      quotaUsageData.map((emp) => {
                        const isQueryOver = emp.queryExceeded ?? (emp.todayQueries >= quotaConfig.dailyMessageLimit);
                        const isTokenOver = emp.tokenExceeded ?? (emp.todayTokens >= quotaConfig.dailyTokenLimit);
                        const isQueryNear = !isQueryOver && emp.queryPercentage >= 85;
                        const isTokenNear = !isTokenOver && emp.tokenPercentage >= 85;
                        const isOver = isQueryOver || isTokenOver;
                        const isNear = !isOver && (isQueryNear || isTokenNear);
                        const cd = getAlertCooldownStatus(emp.name, quotaConfig.alertIntervalHours || 6);

                        return (
                          <tr 
                            key={emp.name} 
                            className={`transition-colors ${
                              isOver 
                                ? 'bg-rose-500/5 hover:bg-rose-500/10 dark:bg-rose-950/20 dark:hover:bg-rose-950/30' 
                                : isNear 
                                ? 'bg-amber-500/5 hover:bg-amber-500/10 dark:bg-amber-950/20 dark:hover:bg-amber-950/30' 
                                : 'hover:bg-slate-50/50 dark:hover:bg-slate-800/30'
                            }`}
                          >
                            <td className="py-3 px-4">
                              <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                                <span>{emp.name}</span>
                                {isOver && (
                                  <span className="w-2 h-2 rounded-full bg-rose-500 animate-ping" title="Quota Exceeded" />
                                )}
                                {isNear && (
                                  <span className="w-2 h-2 rounded-full bg-amber-500" title="Near Limit (85%+)" />
                                )}
                              </div>
                              <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">{emp.email}</div>
                            </td>

                            {/* Message Progress */}
                            <td className="py-3.5 px-4 min-w-[150px]">
                              <div className="flex items-center justify-between text-xs mb-1">
                                <span className={`font-mono font-bold ${
                                  isQueryOver 
                                    ? 'text-rose-600 dark:text-rose-400' 
                                    : isQueryNear 
                                    ? 'text-amber-600 dark:text-amber-400' 
                                    : 'text-slate-700 dark:text-slate-300 font-semibold'
                                }`}>
                                  {emp.todayQueries} / {quotaConfig.dailyMessageLimit}
                                </span>
                                <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded font-bold ${
                                  isQueryOver 
                                    ? 'text-rose-600 dark:text-rose-400 bg-rose-500/10 border border-rose-500/20' 
                                    : isQueryNear 
                                    ? 'text-amber-600 dark:text-amber-400 bg-amber-500/10 border border-amber-500/20' 
                                    : 'text-slate-400'
                                }`}>
                                  {emp.queryPercentage}%
                                </span>
                              </div>
                              <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                                <div 
                                  className={`h-full transition-all rounded-full ${
                                    isQueryOver 
                                      ? 'bg-rose-500 shadow-xs shadow-rose-500/50' 
                                      : isQueryNear 
                                      ? 'bg-amber-500 shadow-xs shadow-amber-500/50' 
                                      : 'bg-blue-500'
                                  }`}
                                  style={{ width: `${Math.min(emp.queryPercentage, 100)}%` }}
                                />
                              </div>
                            </td>

                            {/* Gemini Token Progress */}
                            <td className="py-3.5 px-4 min-w-[170px]">
                              <div className="flex items-center justify-between text-xs mb-1">
                                <span className={`font-mono font-bold ${
                                  isTokenOver 
                                    ? 'text-rose-600 dark:text-rose-400' 
                                    : isTokenNear 
                                    ? 'text-amber-600 dark:text-amber-400' 
                                    : 'text-slate-700 dark:text-slate-300 font-semibold'
                                }`}>
                                  {emp.todayTokens.toLocaleString()} / {(quotaConfig.dailyTokenLimit / 1000).toLocaleString()}k
                                </span>
                                <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded font-bold ${
                                  isTokenOver 
                                    ? 'text-rose-600 dark:text-rose-400 bg-rose-500/10 border border-rose-500/20' 
                                    : isTokenNear 
                                    ? 'text-amber-600 dark:text-amber-400 bg-amber-500/10 border border-amber-500/20' 
                                    : 'text-slate-400'
                                }`}>
                                  {emp.tokenPercentage}%
                                </span>
                              </div>
                              <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                                <div 
                                  className={`h-full transition-all rounded-full ${
                                    isTokenOver 
                                      ? 'bg-rose-500 shadow-xs shadow-rose-500/50' 
                                      : isTokenNear 
                                      ? 'bg-amber-500 shadow-xs shadow-amber-500/50' 
                                      : 'bg-emerald-500'
                                  }`}
                                  style={{ width: `${Math.min(emp.tokenPercentage, 100)}%` }}
                                />
                              </div>
                            </td>

                            {/* Status Badge */}
                            <td className="py-3.5 px-4 whitespace-nowrap">
                              {emp.wasResetToday && !isOver ? (
                                <span 
                                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 border border-cyan-500/20"
                                  title={`Reset by Admin today at ${emp.resetAt ? new Date(emp.resetAt).toLocaleTimeString() : 'recently'}`}
                                >
                                  <RotateCcw className="w-3 h-3" />
                                  Reset by Admin
                                </span>
                              ) : isOver ? (
                                <div className="flex items-center gap-1.5">
                                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20">
                                    <AlertTriangle className="w-3 h-3" />
                                    Exceeded
                                  </span>
                                  {cd.inCooldown && (
                                    <span className="text-[10px] text-slate-400 font-mono" title={`Next reminder in ~${cd.remainingHours}h`}>
                                      ({cd.remainingHours}h)
                                    </span>
                                  )}
                                </div>
                              ) : isNear ? (
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
                                  <AlertCircle className="w-3 h-3" />
                                  Near Limit ({Math.max(emp.tokenPercentage, emp.queryPercentage)}%)
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                                  <Check className="w-3 h-3" />
                                  Normal
                                </span>
                              )}
                            </td>

                            {/* Actions: Reset Quota + Notify Teams */}
                            <td className="py-3.5 px-4 text-right whitespace-nowrap">
                              <div className="flex items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleResetUserQuota(emp, 'queries')}
                                  className="px-2 py-1 rounded-lg text-[11px] font-medium text-slate-600 hover:text-indigo-600 dark:text-slate-400 dark:hover:text-indigo-400 hover:bg-indigo-500/10 transition-colors inline-flex items-center gap-1 cursor-pointer"
                                  title={`Reset only daily question count for ${emp.name} to 0`}
                                >
                                  <RotateCcw className="w-3 h-3" />
                                  <span>Queries</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => handleResetUserQuota(emp, 'tokens')}
                                  className="px-2 py-1 rounded-lg text-[11px] font-medium text-slate-600 hover:text-emerald-600 dark:text-slate-400 dark:hover:text-emerald-400 hover:bg-emerald-500/10 transition-colors inline-flex items-center gap-1 cursor-pointer"
                                  title={`Reset only daily token count for ${emp.name} to 0`}
                                >
                                  <RotateCcw className="w-3 h-3" />
                                  <span>Tokens</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => handleResetUserQuota(emp, 'all')}
                                  className="px-2 py-1 rounded-lg text-[11px] font-medium text-slate-600 hover:text-amber-600 dark:text-slate-400 dark:hover:text-amber-400 hover:bg-amber-500/10 transition-colors inline-flex items-center gap-1 cursor-pointer"
                                  title={`Reset both queries and tokens for ${emp.name} to 0`}
                                >
                                  <RotateCcw className="w-3 h-3" />
                                  <span>All</span>
                                </button>

                                <button
                                  type="button"
                                  disabled={testUserAlerting === emp.name}
                                  onClick={() => handleSendManualAlert(emp)}
                                  className="px-2.5 py-1 rounded-lg text-xs font-semibold text-blue-600 hover:text-blue-500 dark:text-blue-400 dark:hover:text-blue-300 hover:bg-blue-500/10 transition-colors inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                  title="Send breach notification alert to Microsoft Teams now"
                                >
                                  {testUserAlerting === emp.name ? (
                                    <Loader2 className="w-3 h-3 animate-spin" />
                                  ) : (
                                    <Send className="w-3 h-3" />
                                  )}
                                  <span>Notify Teams</span>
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


            {/* 4. Recent Alerts Dispatch History */}
            {alertHistory.length > 0 && (
              <div className="space-y-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-slate-400" />
                  <span>Recent Teams Alerts Dispatched</span>
                </h4>
                <div className="border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden bg-white dark:bg-slate-950/40">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-50 dark:bg-slate-950/80 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 uppercase tracking-wider text-[10px]">
                        <th className="py-2.5 px-4 font-bold">Timestamp</th>
                        <th className="py-2.5 px-4 font-bold">Employee</th>
                        <th className="py-2.5 px-4 font-bold">Breached Limit</th>
                        <th className="py-2.5 px-4 font-bold">Dispatched Payload</th>
                        <th className="py-2.5 px-4 font-bold text-right">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                      {alertHistory.slice(0, 5).map((alert, i) => (
                        <tr key={alert.id || i} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                          <td className="py-2.5 px-4 font-mono text-[11px] text-slate-500">
                            {alert.timestamp ? new Date(alert.timestamp).toLocaleTimeString() : 'Just now'}
                          </td>
                          <td className="py-2.5 px-4 font-semibold text-slate-900 dark:text-white">
                            {alert.employeeName}
                          </td>
                          <td className="py-2.5 px-4 font-mono text-[11px]">
                            {alert.todayQueries}/{alert.queryLimit} queries • {alert.todayTokens?.toLocaleString()}/{alert.tokenLimit?.toLocaleString()} tkn
                          </td>
                          <td className="py-2.5 px-4 text-[11px] text-slate-500 truncate max-w-xs">
                            {alert.summary}
                          </td>
                          <td className="py-2.5 px-4 text-right">
                            <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              alert.success 
                                ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400' 
                                : 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
                            }`}>
                              {alert.status || 'Delivered'}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

          </div>
        )}

      </div>
    </div>
  );
}
