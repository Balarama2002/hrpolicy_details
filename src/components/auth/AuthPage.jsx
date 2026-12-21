import React, { useState } from 'react';
import {
  Sun,
  Moon,
  ArrowRight,
  Loader2,
  AlertCircle,
  Sparkles,
  MessageSquareText,
  TicketCheck,
  BarChart3,
  Building2,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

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
    <div className="min-h-screen w-full flex flex-col lg:flex-row bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 transition-colors duration-300 overflow-x-hidden font-sans">

      {/* =========================================================================
          LEFT PANEL: ENTERPRISE BRAND SHOWCASE WITH SMOOTH BACKGROUND TRANSITIONS
          ========================================================================= */}
      <div className="relative w-full lg:w-[56%] xl:w-[58%] min-h-[340px] lg:min-h-screen flex flex-col justify-between p-8 sm:p-12 lg:p-16 xl:p-20 overflow-hidden bg-gradient-to-br from-slate-950 via-[#0c1631] to-[#0f172a] animate-gradient-flow text-white select-none">

        {/* Animated Ambient Aurora Layers */}
        <div
          className="pointer-events-none absolute -top-28 -left-24 w-[460px] h-[460px] rounded-full bg-blue-600/20 blur-[120px] animate-aurora-slow"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute top-1/3 -right-24 w-[420px] h-[420px] rounded-full bg-indigo-500/20 blur-[130px] animate-aurora-reverse"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -bottom-32 left-1/4 w-[380px] h-[380px] rounded-full bg-cyan-500/15 blur-[120px] animate-aurora-slow"
          aria-hidden="true"
        />

        {/* Subtle Architectural Grid Overlay */}
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.06]"
          style={{
            backgroundImage:
              'linear-gradient(to right, rgba(255,255,255,0.2) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.2) 1px, transparent 1px)',
            backgroundSize: '48px 48px',
          }}
          aria-hidden="true"
        />

        {/* Top Brand Mark */}
        <div className="relative z-10 flex items-center gap-3.5 animate-fadeIn">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-blue-600 via-indigo-500 to-cyan-400 flex items-center justify-center shadow-lg shadow-blue-500/25 ring-1 ring-white/15">
            <Sparkles className="w-5 h-5 text-white" />
          </div>
          <div>
            <div className="text-lg font-bold tracking-tight text-white">HR Companion</div>
            <div className="text-[11px] font-medium text-slate-400 tracking-wide">
              Enterprise People &amp; Policy Portal
            </div>
          </div>
        </div>

        {/* Center Executive Messaging */}
        <div className="relative z-10 my-10 lg:my-0 max-w-xl space-y-7 animate-fadeIn">
          <div className="space-y-4">
            <h1 className="text-3xl sm:text-4xl lg:text-[42px] font-extrabold tracking-tight leading-[1.14] text-white">
              Your Modern Workplace
              <span className="block bg-gradient-to-r from-blue-400 via-indigo-300 to-cyan-300 bg-clip-text text-transparent">
                HR Companion
              </span>
            </h1>
            <p className="text-sm sm:text-base text-slate-300/90 leading-relaxed max-w-lg">
              Centralized HR policy guidance, seamless employee support escalations, and executive workforce insights—designed for your organization.
            </p>
          </div>

          {/* Clean Enterprise Capability Pillars (No technical/latency/auth metrics) */}
          <div className="space-y-3.5 pt-2">
            <div className="flex items-start gap-3.5 p-3.5 rounded-2xl bg-white/[0.04] border border-white/[0.08] backdrop-blur-sm transition-colors hover:bg-white/[0.07]">
              <div className="w-9 h-9 rounded-xl bg-blue-500/15 border border-blue-400/25 flex items-center justify-center text-blue-300 shrink-0">
                <MessageSquareText className="w-4 h-4" />
              </div>
              <div>
                <div className="text-sm font-semibold text-white">Instant Policy Guidance</div>
                <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                  Consistent, accurate answers across leave, benefits, payroll, and company guidelines.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3.5 p-3.5 rounded-2xl bg-white/[0.04] border border-white/[0.08] backdrop-blur-sm transition-colors hover:bg-white/[0.07]">
              <div className="w-9 h-9 rounded-xl bg-indigo-500/15 border border-indigo-400/25 flex items-center justify-center text-indigo-300 shrink-0">
                <TicketCheck className="w-4 h-4" />
              </div>
              <div>
                <div className="text-sm font-semibold text-white">Unified Case &amp; Ticket Tracking</div>
                <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                  Real-time visibility into HR support requests, updates, and resolution status.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3.5 p-3.5 rounded-2xl bg-white/[0.04] border border-white/[0.08] backdrop-blur-sm transition-colors hover:bg-white/[0.07]">
              <div className="w-9 h-9 rounded-xl bg-cyan-500/15 border border-cyan-400/25 flex items-center justify-center text-cyan-300 shrink-0">
                <BarChart3 className="w-4 h-4" />
              </div>
              <div>
                <div className="text-sm font-semibold text-white">Actionable Workforce Insights</div>
                <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                  Clear trends and analytics tailored for leadership, HR teams, and employees.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Subtle Brand Footer */}
        <div className="relative z-10 pt-6 border-t border-white/10 flex items-center justify-between text-xs text-slate-400">
          <div className="flex items-center gap-2">
            <Building2 className="w-4 h-4 text-blue-400" />
            <span>Enterprise HR Companion</span>
          </div>
          <span className="text-slate-500">v2.0</span>
        </div>
      </div>

      {/* =========================================================================
          RIGHT PANEL: CLEAN ENTERPRISE MICROSOFT SIGN-IN
          ========================================================================= */}
      <div className="w-full lg:w-[44%] xl:w-[42%] min-h-[420px] lg:min-h-screen flex flex-col justify-between p-8 sm:p-12 lg:p-16 bg-white dark:bg-slate-950 transition-colors duration-300 relative">

        {/* Top Bar with Theme Toggle */}
        <div className="flex items-center justify-between w-full">
          <div className="flex items-center gap-2 lg:hidden">
            <Sparkles className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <span className="text-sm font-bold text-slate-900 dark:text-white">HR Companion</span>
          </div>
          <div className="hidden lg:block" />

          <button
            onClick={onToggleTheme}
            className="p-2.5 text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white bg-slate-100 hover:bg-slate-200 dark:bg-slate-900 dark:hover:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 transition-all shadow-sm active:scale-95 cursor-pointer"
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

        {/* Center Sign-In Card */}
        <div className="w-full max-w-sm mx-auto my-auto py-10 space-y-7 animate-fadeIn">
          <div className="space-y-2.5">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-blue-600 to-indigo-600 flex items-center justify-center text-white shadow-md shadow-blue-500/20 mb-5">
              <Sparkles className="w-5 h-5" />
            </div>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight">
              Welcome to HR Companion
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
              Sign in with your corporate Microsoft account to access your workspace.
            </p>
          </div>

          {authError && (
            <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/25 flex items-start gap-3 text-rose-600 dark:text-rose-400 text-xs animate-fadeIn">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="flex-1 font-medium leading-relaxed">{authError}</div>
            </div>
          )}

          <div className="space-y-4 pt-1">
            <button
              type="button"
              onClick={handleMicrosoftLogin}
              disabled={isRedirecting}
              className="w-full py-3.5 px-6 rounded-xl text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 active:scale-[0.99] transition-all duration-200 shadow-lg shadow-slate-900/10 dark:shadow-blue-600/25 flex items-center justify-center gap-3 disabled:opacity-50 cursor-pointer"
            >
              {isRedirecting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Connecting to Microsoft...</span>
                </>
              ) : (
                <>
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 21 21" aria-hidden="true">
                    <rect x="1" y="1" width="9" height="9" fill="#f25022" />
                    <rect x="11" y="1" width="9" height="9" fill="#7fba00" />
                    <rect x="1" y="11" width="9" height="9" fill="#00a4ef" />
                    <rect x="11" y="11" width="9" height="9" fill="#ffb900" />
                  </svg>
                  <span>Sign in with Microsoft</span>
                  <ArrowRight className="w-4 h-4 opacity-80" />
                </>
              )}
            </button>

            <p className="text-[11px] text-center text-slate-400 dark:text-slate-500 leading-relaxed">
              Access is restricted to authorized company employees.
            </p>
          </div>
        </div>

        {/* Clean Bottom Footer */}
        <div className="w-full pt-5 border-t border-slate-100 dark:border-slate-900 text-center">
          <p className="text-[11px] text-slate-400 dark:text-slate-500">
            HR Companion • Corporate Single Sign-On
          </p>
        </div>
      </div>

    </div>
  );
}
