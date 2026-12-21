import React, { useState } from 'react';
import { Sun, Moon, ArrowRight, Loader2, AlertCircle, Sparkles } from 'lucide-react';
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
    <div className="relative min-h-screen w-full flex flex-col justify-between bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 transition-colors duration-300 overflow-hidden font-sans">

      {/* Unified Full-Screen Animated Ambient Background (Matches Light & Dark Modes Seamlessly) */}
      <div
        className="pointer-events-none absolute -top-32 -left-32 w-[520px] h-[520px] rounded-full bg-blue-500/15 dark:bg-blue-600/20 blur-[130px] animate-aurora-slow"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute top-1/3 -right-32 w-[480px] h-[480px] rounded-full bg-indigo-500/15 dark:bg-indigo-500/20 blur-[140px] animate-aurora-reverse"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute -bottom-36 left-1/3 w-[440px] h-[440px] rounded-full bg-cyan-500/10 dark:bg-cyan-500/15 blur-[130px] animate-aurora-slow"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.04] dark:opacity-[0.06]"
        style={{
          backgroundImage:
            'linear-gradient(to right, currentColor 1px, transparent 1px), linear-gradient(to bottom, currentColor 1px, transparent 1px)',
          backgroundSize: '56px 56px',
        }}
        aria-hidden="true"
      />

      {/* Top Bar */}
      <header className="relative z-10 w-full max-w-7xl mx-auto px-6 sm:px-10 pt-6 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-blue-600 via-indigo-500 to-cyan-400 flex items-center justify-center shadow-md shadow-blue-500/20">
            <Sparkles className="w-4 h-4 text-white" />
          </div>
          <span className="text-base font-bold tracking-tight text-slate-900 dark:text-white">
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

      {/* Centered Enterprise Sign-In Card */}
      <main className="relative z-10 flex-1 flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-md rounded-3xl bg-white/85 dark:bg-slate-900/80 backdrop-blur-xl border border-slate-200/80 dark:border-slate-800/90 shadow-2xl shadow-slate-900/5 dark:shadow-black/40 p-8 sm:p-10 space-y-7 animate-fadeIn">
          <div className="text-center space-y-2.5">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-gradient-to-tr from-blue-600 via-indigo-500 to-cyan-400 flex items-center justify-center text-white shadow-lg shadow-blue-500/25 mb-4">
              <Sparkles className="w-5 h-5" />
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight">
              HR Companion
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
              Sign in with your corporate Microsoft account to continue.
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
      </main>

      {/* Minimal Footer */}
      <footer className="relative z-10 pb-6 text-center text-[11px] text-slate-400 dark:text-slate-600">
        HR Companion • Corporate Single Sign-On
      </footer>
    </div>
  );
}
