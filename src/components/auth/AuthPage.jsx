import React, { useState, useRef, useEffect } from 'react';
import { 
  Bot, Sun, Moon, Shield, Server, Activity, Users, 
  Sparkles, CheckCircle2, Lock, ArrowRight, ArrowLeft, Loader2, 
  KeyRound, Mail, AlertCircle, RefreshCw, Zap, ShieldCheck 
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { validateCompanyEmail } from '../../utils/validation';

export default function AuthPage({ theme = 'dark', onToggleTheme }) {
  const { signInWithMicrosoft, authError, clearAuthError } = useAuth();
  const [isRedirecting, setIsRedirecting] = useState(false);
  const isDark = theme === 'dark';

  const handleMicrosoftLogin = () => {
    clearAuthError?.();
    setIsRedirecting(true);
    signInWithMicrosoft();
  };

  return (
    <div className="min-h-screen w-full flex flex-col lg:flex-row bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 transition-colors duration-200 overflow-x-hidden font-sans">
      
      {/* =========================================================================
          LEFT SIDE: FULL-SCREEN ENTERPRISE HERO & TELEMETRY (Edge-to-Edge)
          ========================================================================= */}
      <div className="hidden lg:flex lg:w-7/12 xl:w-7/12 min-h-screen flex-col justify-between p-12 xl:p-20 bg-gradient-to-br from-slate-950 via-slate-900 to-blue-950/60 border-r border-slate-800/80 relative overflow-hidden select-none">
        
        {/* Ambient Glows */}
        <div className="absolute top-0 left-0 w-[42rem] h-[42rem] bg-blue-600/15 rounded-full blur-[130px] pointer-events-none" />
        <div className="absolute bottom-0 right-0 w-[38rem] h-[38rem] bg-indigo-600/15 rounded-full blur-[130px] pointer-events-none" />

        {/* Top Brand Header */}
        <div className="relative z-10">
          <div className="flex items-center gap-4 mb-10">
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-blue-600 to-indigo-600 flex items-center justify-center shadow-xl shadow-blue-500/25 ring-4 ring-blue-500/10">
              <Bot className="w-7 h-7 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2.5">
                <span className="text-sm font-bold tracking-widest uppercase text-blue-400 font-mono">
                  TechyGeekHub
                </span>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-blue-500/15 text-blue-400 border border-blue-500/30">
                  Zero Trust • OTP Auth
                </span>
              </div>
              <h1 className="text-2xl font-black text-white tracking-tight">
                HR Agent Analytics
              </h1>
            </div>
          </div>

          {/* Main Headline */}
          <div className="max-w-2xl">
            <h2 className="text-3xl xl:text-5xl font-black text-white tracking-tight leading-[1.15] mb-6">
              AI Query Intelligence & <br />
              <span className="bg-gradient-to-r from-blue-400 via-indigo-400 to-violet-400 bg-clip-text text-transparent">
                Role-Based Employee Telemetry
              </span>
            </h2>

            <p className="text-sm xl:text-base text-slate-300 leading-relaxed mb-10 max-w-xl">
              Passwordless corporate single sign-on with role-based access. Administrators monitor organization-wide token economics while technical staff track personal queries.
            </p>
          </div>

          {/* Real-time Telemetry Showcase Grid */}
          <div className="grid grid-cols-2 gap-4 max-w-xl">
            <div className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800/80 backdrop-blur-md space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium text-slate-400">Resolution Accuracy</span>
                <span className="w-2 h-2 rounded-full bg-emerald-400" />
              </div>
              <div className="text-2xl font-black text-white tracking-tight">99.4%</div>
              <p className="text-[10px] text-emerald-400 font-medium">+1.8% vs last week</p>
            </div>

            <div className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800/80 backdrop-blur-md space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium text-slate-400">Avg Agent Latency</span>
                <Zap className="w-3.5 h-3.5 text-amber-400" />
              </div>
              <div className="text-2xl font-black text-white tracking-tight">380ms</div>
              <p className="text-[10px] text-slate-400 font-medium">Real-time inference</p>
            </div>

            <div className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800/80 backdrop-blur-md space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium text-slate-400">Access Control</span>
                <ShieldCheck className="w-3.5 h-3.5 text-blue-400" />
              </div>
              <div className="text-lg font-bold text-white tracking-tight">Admin & Technical</div>
              <p className="text-[10px] text-slate-400 font-medium">RBAC data scoping</p>
            </div>

            <div className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800/80 backdrop-blur-md space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium text-slate-400">Authentication</span>
                <KeyRound className="w-3.5 h-3.5 text-indigo-400" />
              </div>
              <div className="text-lg font-bold text-white tracking-tight">Microsoft Outlook SSO</div>
              <p className="text-[10px] text-emerald-400 font-medium">Entra ID + DB Verified</p>
            </div>
          </div>
        </div>

        {/* Bottom System Status Bar */}
        <div className="relative z-10 pt-8 border-t border-slate-800/80 flex items-center justify-between text-xs text-slate-400">
          <div className="flex items-center gap-2.5">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
            <span className="font-semibold text-slate-300">
              All Systems Operational
            </span>
          </div>
          <div className="flex items-center gap-2 text-slate-400">
            <Shield className="w-4 h-4 text-blue-400" />
            <span>Encrypted Corporate SSO</span>
          </div>
        </div>
      </div>

      {/* =========================================================================
          RIGHT SIDE: FULL-SCREEN OTP AUTHENTICATION PANEL (Edge-to-Edge)
          ========================================================================= */}
      <div className="w-full lg:w-5/12 xl:w-5/12 min-h-screen flex flex-col justify-between p-6 sm:p-10 lg:p-12 xl:p-16 bg-white dark:bg-slate-900 transition-colors relative">
        
        {/* Top Header Bar */}
        <div className="flex items-center justify-between w-full pb-4">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-blue-500" />
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 font-mono">
              Corporate Single Sign-On
            </span>
          </div>

          <button
            onClick={onToggleTheme}
            className="p-2.5 text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white bg-slate-100 dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700/80 transition-all shadow-sm active:scale-95 cursor-pointer"
            title={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            aria-label="Toggle theme"
          >
            {isDark ? (
              <Sun className="w-4 h-4 text-amber-400" />
            ) : (
              <Moon className="w-4 h-4 text-indigo-600" />
            )}
          </button>
        </div>

        {/* Centered Form Area */}
        <div className="w-full max-w-md mx-auto my-auto py-6">
          
          {/* Mobile-Only Header Branding */}
          <div className="lg:hidden flex flex-col items-center text-center mb-8">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-blue-600 to-indigo-600 flex items-center justify-center shadow-lg shadow-blue-500/25 mb-3">
              <Bot className="w-6 h-6 text-white" />
            </div>
            <h2 className="text-xl font-extrabold text-slate-900 dark:text-white tracking-tight">
              TGH HR Agent Analytics
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Sign in with your Microsoft Outlook account
            </p>
          </div>

          {/* Alerts */}
          {authError && (
            <div className="mb-6 p-4 rounded-2xl bg-rose-500/10 border border-rose-500/20 flex items-start gap-3 text-rose-600 dark:text-rose-400 text-xs animate-fadeIn">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="flex-1 font-medium leading-relaxed">{authError}</div>
            </div>
          )}

          {/* MICROSOFT OUTLOOK SSO LOGIN */}
          <div className="space-y-6 animate-fadeIn">
            <div>
              <div className="w-12 h-12 rounded-2xl bg-blue-500/10 dark:bg-blue-500/20 border border-blue-500/30 flex items-center justify-center text-blue-600 dark:text-blue-400 mb-4 shadow-sm">
                <ShieldCheck className="w-6 h-6" />
              </div>
              <h3 className="text-2xl font-black text-slate-900 dark:text-white tracking-tight">
                Sign In to Analytics
              </h3>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1.5 leading-relaxed">
                Sign in directly with your corporate Microsoft Outlook account. Your account is verified against Microsoft Entra ID and the HR Agent user directory.
              </p>
            </div>

            <div className="p-3.5 rounded-2xl bg-blue-50/60 dark:bg-slate-800/50 border border-blue-200/80 dark:border-slate-700/80 text-xs text-slate-600 dark:text-slate-300 flex items-start gap-3">
              <ShieldCheck className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <div className="font-bold text-blue-600 dark:text-blue-400">
                  Admin-Provisioned Outlook Accounts Only
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  Only <strong>@techygeekhub.com</strong> Outlook accounts provisioned by an Administrator in the Admin Portal can access the dashboard.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleMicrosoftLogin}
              disabled={isRedirecting}
              className="w-full py-3.5 px-6 rounded-2xl text-xs sm:text-sm font-bold text-white bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 active:scale-[0.99] transition-all shadow-lg shadow-blue-500/25 flex items-center justify-center gap-3 disabled:opacity-50 cursor-pointer"
            >
              {isRedirecting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Redirecting to Microsoft...</span>
                </>
              ) : (
                <>
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 21 21" aria-hidden="true">
                    <rect x="1" y="1" width="9" height="9" fill="#f25022" />
                    <rect x="11" y="1" width="9" height="9" fill="#7fba00" />
                    <rect x="1" y="11" width="9" height="9" fill="#00a4ef" />
                    <rect x="11" y="11" width="9" height="9" fill="#ffb900" />
                  </svg>
                  <span>Sign in with Microsoft (Outlook)</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </div>

        </div>

        {/* Footer Security Notice */}
        <div className="w-full pt-6 border-t border-slate-100 dark:border-slate-800 text-center">
          <p className="text-[11px] text-slate-400 dark:text-slate-500 flex items-center justify-center gap-1.5">
            <Shield className="w-3.5 h-3.5 text-blue-500 shrink-0" />
            <span>Authorized Corporate Personnel Only • TechyGeekHub</span>
          </p>
        </div>

      </div>

    </div>
  );
}
