import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { hostingerAuthService } from '../services/hostingerAuthService';
import { 
  getSupabaseClient, 
  isSupabaseConfigured, 
  saveSupabaseConfig, 
  getSupabaseConfig 
} from '../services/supabaseClient';
import { validateCompanyEmail } from '../utils/validation';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [session, setSession] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [authProvider, setAuthProvider] = useState('hostinger');
  const [dbStatus, setDbStatus] = useState({
    connected: true,
    host: 'localhost',
    dbName: 'Enterprise Database',
    tableExists: true,
    isChecking: false,
  });

  const [supabaseConfig, setSupabaseConfig] = useState(getSupabaseConfig());

  // Check DB status on mount
  const checkDatabaseStatus = useCallback(async () => {
    setDbStatus(prev => ({ ...prev, isChecking: true }));
    try {
      const res = await hostingerAuthService.testConnection();
      setDbStatus({
        connected: res.connected !== false,
        host: res.database_host || 'localhost',
        dbName: res.database_name || 'Enterprise Database',
        tableExists: res.table_exists !== false,
        isChecking: false,
      });
    } catch (err) {
      setDbStatus(prev => ({ ...prev, connected: false, isChecking: false }));
    }
  }, []);

  // Initialize session on mount
  useEffect(() => {
    const initAuth = async () => {
      setIsLoading(true);

      // 1. Check cached session
      const cached = hostingerAuthService.getSession();
      if (cached && cached.user) {
        const u = cached.user;
        setUser({
          ...u,
          role: u.role || 'technical',
          user_metadata: {
            full_name: u.full_name || u.name || '',
            department: u.department || 'Engineering & IT',
          },
        });
        setSession(cached);
      }

      // 2. Test database status
      await checkDatabaseStatus();

      setIsLoading(false);
    };

    initAuth();
  }, [checkDatabaseStatus]);

  // Request 6-digit OTP
  const sendOtp = useCallback(async (emailOrUsername) => {
    return await hostingerAuthService.sendOtp(emailOrUsername);
  }, []);

  // Verify 6-digit OTP and login
  const verifyOtp = useCallback(async (email, otp) => {
    const res = await hostingerAuthService.verifyOtp(email, otp);
    const u = res.user;
    const formattedUser = {
      ...u,
      role: u.role || 'technical',
      user_metadata: {
        full_name: u.full_name || u.name || '',
        department: u.department || 'Engineering & IT',
      },
    };
    setUser(formattedUser);
    setSession({ user: formattedUser, token: res.token });
    return res;
  }, []);

  // Sign In using password (fallback)
  const signIn = useCallback(async (email, password) => {
    const res = await hostingerAuthService.signIn(email, password);
    const u = res.user;
    const formattedUser = {
      ...u,
      role: u.role || 'technical',
      user_metadata: {
        full_name: u.full_name || u.name || '',
        department: u.department || 'Engineering & IT',
      },
    };
    setUser(formattedUser);
    setSession({ user: formattedUser, token: res.token });
    return res;
  }, []);

  // Complete Microsoft Entra ID SSO login
  const completeEntraLogin = useCallback((u, token) => {
    hostingerAuthService.setSession(u, token);
    const formattedUser = {
      ...u,
      role: u.role || 'technical',
      user_metadata: {
        full_name: u.full_name || u.name || '',
        department: u.department || 'Engineering & IT',
      },
    };
    setUser(formattedUser);
    setSession({ user: formattedUser, token });
  }, []);

  const startEntraOAuth = useCallback(async (origin) => {
    return await hostingerAuthService.startEntraOAuth(origin);
  }, []);

  const bulkAddUsers = useCallback(async (users, tenantId) => {
    return await hostingerAuthService.bulkAddUsers(users, tenantId);
  }, []);

  // Sign Out
  const signOut = useCallback(async () => {
    hostingerAuthService.clearSession();
    setUser(null);
    setSession(null);
  }, []);

  // Admin Portal methods
  const listUsers = useCallback(async (tenantId = null) => {
    return await hostingerAuthService.listUsers(tenantId);
  }, []);

  const addUser = useCallback(async (userData) => {
    return await hostingerAuthService.addUser(userData);
  }, []);

  const updateUserRole = useCallback(async (email, role) => {
    const res = await hostingerAuthService.updateUserRole(email, role);
    // If updating current user's role, update state
    if (user && user.email === email) {
      setUser(prev => ({ ...prev, role }));
    }
    return res;
  }, [user]);

  const deleteUser = useCallback(async (email) => {
    return await hostingerAuthService.deleteUser(email);
  }, []);

  const deleteAllUsers = useCallback(async (preserveEmail) => {
    return await hostingerAuthService.deleteAllUsers(preserveEmail);
  }, []);

  const syncUsers = useCallback(async () => {
    return await hostingerAuthService.syncUsers();
  }, []);

  const listTenants = useCallback(async () => {
    return await hostingerAuthService.listTenants();
  }, []);

  const addTenant = useCallback(async (tenantData) => {
    return await hostingerAuthService.addTenant(tenantData);
  }, []);

  const updateTenant = useCallback(async (tenantData) => {
    return await hostingerAuthService.updateTenant(tenantData);
  }, []);

  const updateTenantStatus = useCallback(async (id, status) => {
    return await hostingerAuthService.updateTenantStatus(id, status);
  }, []);

  const deleteTenant = useCallback(async (id) => {
    return await hostingerAuthService.deleteTenant(id);
  }, []);

  const listConnectors = useCallback(async (tenantId, category = '') => {
    return await hostingerAuthService.listConnectors(tenantId, category);
  }, []);

  const saveConnector = useCallback(async (payload) => {
    return await hostingerAuthService.saveConnector(payload);
  }, []);

  const deleteConnector = useCallback(async (id, tenantId) => {
    return await hostingerAuthService.deleteConnector(id, tenantId);
  }, []);

  const syncConnector = useCallback(async (id, tenantId) => {
    return await hostingerAuthService.syncConnector(id, tenantId);
  }, []);

  const browseConnectorFiles = useCallback(async (id, tenantId, folderId = '') => {
    return await hostingerAuthService.browseConnectorFiles(id, tenantId, folderId);
  }, []);

  const syncSelectedFiles = useCallback(async (id, tenantId, files = []) => {
    return await hostingerAuthService.syncSelectedFiles(id, tenantId, files);
  }, []);

  const deployWorkspace = useCallback(async (tenantId, selectedConnectorIds = null) => {
    return await hostingerAuthService.deployWorkspace(tenantId, selectedConnectorIds);
  }, []);

  const startGoogleOAuth = useCallback(async (payload) => {
    return await hostingerAuthService.startGoogleOAuth(payload);
  }, []);

  const startMicrosoftOAuth = useCallback(async (payload) => {
    return await hostingerAuthService.startMicrosoftOAuth(payload);
  }, []);

  const listSlackChannels = useCallback(async (id, tenantId) => {
    return await hostingerAuthService.listSlackChannels(id, tenantId);
  }, []);

  const saveSlackChannel = useCallback(async (id, tenantId, channel) => {
    return await hostingerAuthService.saveSlackChannel(id, tenantId, channel);
  }, []);

  const listProviderModels = useCallback(async (provider, apiKey) => {
    return await hostingerAuthService.listProviderModels(provider, apiKey);
  }, []);

  const isAdmin = user?.role === 'admin' || user?.role === 'super_admin';
  const isHR = user?.role === 'hr';
  const canViewOrgAnalytics = isAdmin || isHR;
  const canViewJiraTickets = isAdmin || isHR;
  const isSuperAdmin = Boolean(
    user && (
      user.role === 'super_admin' ||
      (user.role === 'admin' && (!user.tenant_id || Number(user.tenant_id) === 1))
    )
  );

  const value = {
    user,
    session,
    isAuthenticated: Boolean(user),
    isAdmin,
    isHR,
    canViewOrgAnalytics,
    canViewJiraTickets,
    isSuperAdmin,
    isLoading,
    authProvider,
    setAuthProvider,
    dbStatus,
    checkDatabaseStatus,
    isConfigured: true,
    sendOtp,
    verifyOtp,
    signIn,
    signOut,
    startEntraOAuth,
    completeEntraLogin,
    listUsers,
    addUser,
    bulkAddUsers,
    updateUserRole,
    deleteUser,
    deleteAllUsers,
    syncUsers,
    listTenants,
    addTenant,
    updateTenant,
    updateTenantStatus,
    deleteTenant,
    listConnectors,
    saveConnector,
    deleteConnector,
    syncConnector,
    browseConnectorFiles,
    syncSelectedFiles,
    deployWorkspace,
    startGoogleOAuth,
    startMicrosoftOAuth,
    listSlackChannels,
    saveSlackChannel,
    listProviderModels,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
