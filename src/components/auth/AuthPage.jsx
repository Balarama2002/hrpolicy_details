import React, { useState } from 'react';
import {
  Sun,
  Moon,
  ArrowRight,
  Loader2,
  AlertCircle,
  Sparkles,
  MessageSquare,
  Ticket,
  BarChart2,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import AmbientBackground from '../AmbientBackground';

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
    <div className="relative min-h-screen w-full flex flex-col justify-between bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 transition-colors duration-300 overflow-hidden font-sans">

      {/* Unified Seamless Animated Background Across Both Sides */}
      <AmbientBackground theme={theme} waveVariant="login" />
      <div
        className="pointer-events-none absolute -top-32 -left-32 w-[560px] h-[560px] rounded-full bg-blue-500/15 dark:bg-blue-600/20 blur-[140px] animate-aurora-slow"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute top-1/3 -right-28 w-[500px] h-[500px] rounded-full bg-indigo-500/15 dark:bg-indigo-500/20 blur-[140px] animate-aurora-reverse"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute -bottom-36 left-1/3 w-[440px] h-[440px] rounded-full bg-cyan-500/10 dark:bg-cyan-500/15 blur-[130px] animate-aurora-slow"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.04] dark:opacity-[0.055]"
        style={{
          backgroundImage:
            'linear-gradient(to right, currentColor 1px, transparent 1px), linear-gradient(to bottom, currentColor 1px, transparent 1px)',
          backgroundSize: '56px 56px',
        }}
        aria-hidden="true"
      />

      {/* Top Header */}
      <header className="relative z-10 w-full max-w-7xl mx-auto px-6 sm:px-10 lg:px-14 pt-6 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-blue-600 via-indigo-500 to-cyan-400 flex items-center justify-center shadow-lg shadow-blue-500/20">
            <Sparkles className="w-5 h-5 text-white" />
          </div>
          <span className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
            HR Companion
          </span>
        </div>

        <button
          onClick={onToggleTheme}
          className="p-2.5 text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white bg-white/80 hover:bg-white dark:bg-slate-900/80 dark:hover:bg-slate-800 backdrop-blur-md rounded-xl border border-slate-200/80 dark:border-slate-800 transition-all shadow-sm active:scale-95 cursor-pointer"
          title={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          aria-label="Toggle theme"
        >
          {isDark ? (
            <Sun className="w-4 h-4 text-amber-400" />
          ) : (
            <Moon className="w-4 h-4 text-indigo-600" />
          )}
        </button>
      </header>

      {/* Asymmetric Split Content: Left Brand & Visual Preview | Right Sign-In Card */}
      <main className="relative z-10 flex-1 w-full max-w-7xl mx-auto px-6 sm:px-10 lg:px-14 py-10 flex items-center">
        <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-center">

          {/* LEFT SIDE: Clean Headline + Visual Workspace Preview */}
          <div className="lg:col-span-7 space-y-8 animate-fadeIn">
            <div className="space-y-4 max-w-xl">
              <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight leading-[1.12] text-slate-900 dark:text-white">
                Your Workplace
                <span className="block bg-gradient-to-r from-blue-600 via-indigo-500 to-cyan-500 dark:from-blue-400 dark:via-indigo-300 dark:to-cyan-300 bg-clip-text text-transparent">
                  HR Companion
                </span>
              </h1>
              <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 leading-relaxed">
                Policy guidance, support tracking, and workforce insights in one unified portal.
              </p>
            </div>

            {/* Minimal Visual UI Composition (No walls of text or fake stats) */}
            <div className="max-w-lg rounded-2xl bg-white/70 dark:bg-slate-900/60 backdrop-blur-xl border border-slate-200/80 dark:border-slate-800/80 p-5 shadow-xl shadow-slate-900/5 dark:shadow-black/30 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-blue-500" />
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    HR Companion Workspace
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-slate-300 dark:bg-slate-700" />
                  <span className="w-2 h-2 rounded-full bg-slate-300 dark:bg-slate-700" />
                  <span className="w-2 h-2 rounded-full bg-slate-300 dark:bg-slate-700" />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="p-3 rounded-xl bg-slate-100/80 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-700/50 space-y-2">
                  <MessageSquare className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">Policies</div>
                </div>
                <div className="p-3 rounded-xl bg-slate-100/80 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-700/50 space-y-2">
                  <Ticket className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                  <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">Tickets</div>
                </div>
                <div className="p-3 rounded-xl bg-slate-100/80 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-700/50 space-y-2">
                  <BarChart2 className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
                  <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">Insights</div>
                </div>
              </div>

              {/* Subtle Visual Activity Bars */}
              <div className="flex items-end gap-1.5 h-10 pt-1 px-1">
                {[38, 62, 48, 78, 56, 88, 70, 95, 64, 82, 74, 90].map((h, idx) => (
                  <div
                    key={idx}
                    className="flex-1 rounded-t-md bg-gradient-to-t from-blue-600/40 to-cyan-400/70 dark:from-blue-500/40 dark:to-cyan-400/60 transition-all duration-500"
                    style={{ height: `${h}%` }}
                  />
                ))}
              </div>
            </div>
          </div>

          {/* RIGHT SIDE: Clean Sign-In Card */}
          <div className="lg:col-span-5 flex justify-center lg:justify-end">
            <div className="w-full max-w-md rounded-3xl bg-white/85 dark:bg-slate-900/80 backdrop-blur-xl border border-slate-200/80 dark:border-slate-800/90 shadow-2xl shadow-slate-900/5 dark:shadow-black/40 p-8 sm:p-10 space-y-7 animate-fadeIn">
              <div className="space-y-2">
                <h2 className="text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight">
                  Sign in
                </h2>
                <p className="text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
                  Use your corporate Microsoft account to access HR Companion.
                </p>
              </div>

              {authError && (
                <div className="p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/25 flex items-start gap-2.5 text-rose-600 dark:text-rose-400 text-xs animate-fadeIn">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div className="flex-1 font-medium leading-relaxed">{authError}</div>
                </div>
              )}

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

              <p className="text-[11px] text-center text-slate-400 dark:text-slate-500">
                Authorized Corporate Access Only
              </p>
            </div>
          </div>

        </div>
      </main>

      {/* Minimal Footer */}
      <footer className="relative z-10 w-full max-w-7xl mx-auto px-6 sm:px-10 lg:px-14 pb-6 flex items-center justify-between text-[11px] text-slate-400 dark:text-slate-600">
        <span>HR Companion</span>
        <span>Corporate Single Sign-On</span>
      </footer>
    </div>
  );
}
