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
  const [authError, setAuthError] = useState('');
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

  // Initialize session on mount (handles Microsoft SSO callback #sso_token=... & ?auth_error=...)
  useEffect(() => {
    const initAuth = async () => {
      setIsLoading(true);

      // 0. Check for Microsoft SSO error or token in URL
      if (typeof window !== 'undefined') {
        const searchParams = new URLSearchParams(window.location.search);
        const urlErr = searchParams.get('auth_error');
        if (urlErr) {
          setAuthError(urlErr);
          searchParams.delete('auth_error');
          const cleanSearch = searchParams.toString();
          window.history.replaceState(null, '', `${window.location.pathname}${cleanSearch ? '?' + cleanSearch : ''}${window.location.hash}`);
        }

        const hash = window.location.hash || '';
        if (hash.includes('sso_token=')) {
          const hashParams = new URLSearchParams(hash.replace(/^#/, ''));
          const ssoToken = hashParams.get('sso_token');
          window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
          if (ssoToken) {
            hostingerAuthService.setSession({}, ssoToken);
          }
        }
      }

      // 1. Check & server-verify cached session (prevents client-side localStorage role tampering)
      const cached = hostingerAuthService.getSession();
      if (cached && cached.token) {
        try {
          const verified = await hostingerAuthService.verifySession();
          const u = verified?.user || cached.user;
          if (u && u.email) {
            const formatted = {
              ...u,
              role: u.role || 'technical',
              user_metadata: {
                full_name: u.full_name || u.name || '',
                department: u.department || 'Engineering & IT',
              },
            };
            hostingerAuthService.setSession(formatted, cached.token);
            setUser(formatted);
            setSession({ user: formatted, token: cached.token });
          } else {
            hostingerAuthService.clearSession();
          }
        } catch (err) {
          // Invalid/expired/forged token -> force clean re-authentication
          hostingerAuthService.clearSession();
          setUser(null);
          setSession(null);
          if (err?.message) setAuthError(err.message);
        }
      } else if (cached && !cached.token) {
        hostingerAuthService.clearSession();
      }

      // 2. Test database status
      await checkDatabaseStatus();

      setIsLoading(false);
    };

    initAuth();
  }, [checkDatabaseStatus]);

  const signInWithMicrosoft = useCallback(() => {
    setAuthError('');
    window.location.href = '/api/auth/microsoft/login';
  }, []);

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

  // Sign Out
  const signOut = useCallback(async () => {
    hostingerAuthService.clearSession();
    try {
      localStorage.removeItem('hr_companion_last_activity_at');
    } catch {}
    setUser(null);
    setSession(null);
  }, []);

  // Auto-logout after 10 minutes of UI inactivity
  useEffect(() => {
    if (!user) return undefined;

    const INACTIVITY_TIMEOUT_MS = 10 * 60 * 1000;
    const LAST_ACTIVITY_KEY = 'hr_companion_last_activity_at';
    let lastRecordedAt = Date.now();
    let timeoutId = null;

    try {
      localStorage.setItem(LAST_ACTIVITY_KEY, String(lastRecordedAt));
    } catch {}

    const triggerInactivityLogout = () => {
      hostingerAuthService.clearSession();
      try {
        localStorage.removeItem(LAST_ACTIVITY_KEY);
      } catch {}
      setUser(null);
      setSession(null);
      setAuthError('You were signed out automatically due to 10 minutes of inactivity.');
    };

    const scheduleTimer = (remainingMs) => {
      if (timeoutId) clearTimeout(timeoutId);
      timeoutId = setTimeout(triggerInactivityLogout, Math.max(1000, remainingMs));
    };

    const recordActivity = () => {
      const now = Date.now();
      if (now - lastRecordedAt < 2000) return;
      lastRecordedAt = now;
      try {
        localStorage.setItem(LAST_ACTIVITY_KEY, String(now));
      } catch {}
      scheduleTimer(INACTIVITY_TIMEOUT_MS);
    };

    const checkElapsed = () => {
      let storedAt = lastRecordedAt;
      try {
        const raw = Number(localStorage.getItem(LAST_ACTIVITY_KEY));
        if (raw && raw > storedAt) storedAt = raw;
      } catch {}
      const elapsed = Date.now() - storedAt;
      if (elapsed >= INACTIVITY_TIMEOUT_MS) {
        triggerInactivityLogout();
      } else {
        scheduleTimer(INACTIVITY_TIMEOUT_MS - elapsed);
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        checkElapsed();
      }
    };

    const handleStorage = (e) => {
      if (e.key === LAST_ACTIVITY_KEY && e.newValue) {
        const val = Number(e.newValue);
        if (val > lastRecordedAt) {
          lastRecordedAt = val;
          scheduleTimer(INACTIVITY_TIMEOUT_MS);
        }
      }
    };

    const events = ['mousedown', 'mousemove', 'keydown', 'scroll', 'touchstart', 'click'];
    events.forEach((evt) => window.addEventListener(evt, recordActivity, { passive: true }));
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('storage', handleStorage);

    scheduleTimer(INACTIVITY_TIMEOUT_MS);
    const intervalId = setInterval(checkElapsed, 15000);

    return () => {
      if (timeoutId) clearTimeout(timeoutId);
      clearInterval(intervalId);
      events.forEach((evt) => window.removeEventListener(evt, recordActivity));
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('storage', handleStorage);
    };
  }, [user]);

  // Admin Portal methods
  const listUsers = useCallback(async () => {
    return await hostingerAuthService.listUsers();
  }, []);

  const addUser = useCallback(async (userData) => {
    return await hostingerAuthService.addUser(userData);
  }, []);

  const bulkAddUsers = useCallback(async (users) => {
    return await hostingerAuthService.bulkAddUsers(users);
  }, []);

  const updateUserRole = useCallback(async (email, role) => {
    const res = await hostingerAuthService.updateUserRole(email, role);
    // If updating current user's role, update state
    if (user && user.email === email) {
      setUser(prev => ({ ...prev, role }));
    }
    return res;
  }, [user]);

  const updateUser = useCallback(async (email, updates) => {
    const res = await hostingerAuthService.updateUser(email, updates);
    if (user && user.email === email) {
      setUser((prev) => ({
        ...prev,
        role: updates.role || prev.role,
        full_name: updates.full_name || prev.full_name,
        user_metadata: {
          ...(prev.user_metadata || {}),
          full_name: updates.full_name || prev.user_metadata?.full_name,
          department: updates.department || prev.user_metadata?.department,
        },
      }));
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

  const value = {
    user,
    session,
    isAuthenticated: Boolean(user),
    isAdmin: user?.role === 'admin',
    isHR: user?.role === 'hr',
    canViewOrgAnalytics: user?.role === 'admin' || user?.role === 'hr',
    canViewJiraTickets: user?.role === 'admin' || user?.role === 'hr',
    isLoading,
    authError,
    clearAuthError: () => setAuthError(''),
    signInWithMicrosoft,
    authProvider,
    setAuthProvider,
    dbStatus,
    checkDatabaseStatus,
    isConfigured: true,
    sendOtp,
    verifyOtp,
    signIn,
    signOut,
    listUsers,
    addUser,
    bulkAddUsers,
    updateUserRole,
    updateUser,
    deleteUser,
    deleteAllUsers,
    syncUsers,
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
