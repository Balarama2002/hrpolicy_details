import React, { useState, useRef, useEffect } from 'react';
import {
  Bot,
  Sun,
  Moon,
  ArrowRight,
  ArrowLeft,
  Loader2,
  Mail,
  AlertCircle,
  CheckCircle2,
  Lock,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { validateCorporateEmailFormat } from '../../utils/validation';

export default function AuthPage({ theme = 'dark', onToggleTheme }) {
  const { sendOtp, verifyOtp, startEntraOAuth, completeEntraLogin } = useAuth();
  const [step, setStep] = useState('email'); // 'email' | 'otp'
  const [identifier, setIdentifier] = useState('');
  const [sentEmail, setSentEmail] = useState('');
  const [devOtpCode, setDevOtpCode] = useState('');
  const [otpDigits, setOtpDigits] = useState(['', '', '', '', '', '']);
  const [isLoading, setIsLoading] = useState(false);
  const [isEntraLoading, setIsEntraLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [successNotice, setSuccessNotice] = useState('');
  const [resendCountdown, setResendCountdown] = useState(0);

  const otpInputRefs = useRef([]);
  const isDark = theme === 'dark';

  useEffect(() => {
    const handleEntraMessage = (event) => {
      if (!event?.data || event.data.type !== 'TGH_ENTRA_LOGIN_DONE') return;
      setIsEntraLoading(false);
      if (event.data.success && event.data.user) {
        completeEntraLogin(event.data.user, event.data.token);
      } else {
        setErrorMessage(event.data.message || 'Microsoft Entra ID sign-in failed.');
      }
    };
    window.addEventListener('message', handleEntraMessage);
    return () => window.removeEventListener('message', handleEntraMessage);
  }, [completeEntraLogin]);

  useEffect(() => {
    let timer;
    if (resendCountdown > 0) {
      timer = setTimeout(() => setResendCountdown(resendCountdown - 1), 1000);
    }
    return () => clearTimeout(timer);
  }, [resendCountdown]);

  const handleEntraSignIn = async () => {
    if (isEntraLoading || isLoading) return;
    setErrorMessage('');
    setSuccessNotice('');
    setIsEntraLoading(true);
    try {
      const res = await startEntraOAuth(window.location.origin);
      const popup = window.open(res.authUrl, 'hr_companion_entra_sso', 'width=540,height=680,scrollbars=yes');
      if (!popup) {
        setIsEntraLoading(false);
        setErrorMessage('Popup was blocked by your browser. Please allow popups and try again.');
        return;
      }
      popup.focus?.();
      const closeTimer = setInterval(() => {
        if (popup.closed) {
          clearInterval(closeTimer);
          setIsEntraLoading(false);
        }
      }, 500);
    } catch (err) {
      setIsEntraLoading(false);
      setErrorMessage(err.message || 'Failed to start Microsoft Entra ID login.');
    }
  };

  const handleRequestOtp = async (e) => {
    e.preventDefault();
    setErrorMessage('');
    setSuccessNotice('');

    let clean = identifier.trim().toLowerCase();
    if (!clean) {
      setErrorMessage('Please enter your corporate email.');
      return;
    }

    if (!clean.includes('@')) {
      clean = `${clean}@techygeekhub.com`;
    }

    const domainErr = validateCorporateEmailFormat(clean);
    if (domainErr) {
      setErrorMessage(domainErr);
      return;
    }

    setIsLoading(true);
    try {
      const res = await sendOtp(clean);
      setSentEmail(res.email || clean);
      setDevOtpCode(res.dev_otp || '');
      setStep('otp');
      setResendCountdown(60);
      setSuccessNotice(`Verification code sent to ${res.email || clean}`);
      setTimeout(() => {
        otpInputRefs.current[0]?.focus();
      }, 100);
    } catch (err) {
      setErrorMessage(err.message || 'Failed to send verification code.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleOtpChange = (index, value) => {
    const cleaned = value.replace(/[^0-9]/g, '');
    const newDigits = [...otpDigits];

    if (cleaned.length > 1) {
      const pasted = cleaned.slice(0, 6).split('');
      pasted.forEach((char, i) => {
        if (index + i < 6) newDigits[index + i] = char;
      });
      setOtpDigits(newDigits);
      const nextFocus = Math.min(index + pasted.length, 5);
      otpInputRefs.current[nextFocus]?.focus();
      return;
    }

    newDigits[index] = cleaned;
    setOtpDigits(newDigits);

    if (cleaned && index < 5) {
      otpInputRefs.current[index + 1]?.focus();
    }
  };

  const handleKeyDown = (index, e) => {
    if (e.key === 'Backspace' && !otpDigits[index] && index > 0) {
      otpInputRefs.current[index - 1]?.focus();
    }
  };

  const handleVerifyOtp = async (e) => {
    e?.preventDefault();
    setErrorMessage('');

    const fullOtp = otpDigits.join('');
    if (fullOtp.length !== 6) {
      setErrorMessage('Please enter the 6-digit verification code.');
      return;
    }

    setIsLoading(true);
    try {
      await verifyOtp(sentEmail, fullOtp);
    } catch (err) {
      setErrorMessage(err.message || 'Invalid or expired verification code.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (otpDigits.every((d) => d !== '') && step === 'otp') {
      handleVerifyOtp();
    }
  }, [otpDigits, step]);

  const handleResend = async () => {
    if (resendCountdown > 0) return;
    setErrorMessage('');
    setIsLoading(true);
    try {
      const res = await sendOtp(sentEmail);
      if (res.dev_otp) setDevOtpCode(res.dev_otp);
      setSuccessNotice(`New verification code sent to ${sentEmail}`);
      setResendCountdown(60);
      setOtpDigits(['', '', '', '', '', '']);
      otpInputRefs.current[0]?.focus();
    } catch (err) {
      setErrorMessage(err.message || 'Failed to resend verification code.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-full flex flex-col justify-between bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 transition-colors duration-200 relative overflow-hidden font-sans">
      {/* Subtle Ambient Background */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="animate-ambient-1 absolute -top-40 left-1/2 -translate-x-1/2 w-[46rem] h-[28rem] rounded-full bg-blue-500/10 dark:bg-blue-600/10 blur-[120px]" />
        <div className="animate-ambient-2 absolute -bottom-40 left-1/3 w-[36rem] h-[24rem] rounded-full bg-indigo-500/10 dark:bg-indigo-600/10 blur-[120px]" />
      </div>

      {/* Top Bar */}
      <header className="relative z-10 w-full max-w-6xl mx-auto px-6 py-5 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-blue-600 to-indigo-600 flex items-center justify-center shadow-md shadow-blue-500/20">
            <Bot className="w-5 h-5 text-white" />
          </div>
          <span className="text-base font-bold tracking-tight text-slate-900 dark:text-white">
            HR Companion
          </span>
        </div>

        <button
          type="button"
          onClick={onToggleTheme}
          className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white shadow-sm transition-colors cursor-pointer"
          title={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          aria-label="Toggle theme"
        >
          {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-indigo-600" />}
        </button>
      </header>

      {/* Centered Enterprise Sign-In Card */}
      <main className="relative z-10 flex-1 flex items-center justify-center px-4 py-6">
        <div className="w-full max-w-[420px] bg-white dark:bg-slate-900/95 border border-slate-200/90 dark:border-slate-800 rounded-3xl shadow-xl shadow-slate-200/60 dark:shadow-black/40 p-7 sm:p-9 backdrop-blur-xl">
          {/* Card Header */}
          <div className="text-center mb-7">
            <div className="w-12 h-12 mx-auto mb-4 rounded-2xl bg-gradient-to-tr from-blue-600 to-indigo-600 flex items-center justify-center shadow-lg shadow-blue-500/25">
              <Bot className="w-6 h-6 text-white" />
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
              {step === 'email' ? 'Welcome back' : 'Check your inbox'}
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1.5">
              {step === 'email'
                ? 'Sign in to HR Companion with your work account'
                : `Enter the 6-digit code sent to ${sentEmail}`}
            </p>
          </div>

          {/* Alerts */}
          {errorMessage && (
            <div className="mb-5 p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/20 flex items-start gap-2.5 text-rose-600 dark:text-rose-400 text-xs">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span className="font-medium leading-relaxed">{errorMessage}</span>
            </div>
          )}

          {successNotice && (
            <div className="mb-5 p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-start gap-2.5 text-emerald-600 dark:text-emerald-400 text-xs">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span className="font-medium leading-relaxed">{successNotice}</span>
            </div>
          )}

          {step === 'email' ? (
            <div className="space-y-5">
              {/* Primary Enterprise SSO */}
              <button
                type="button"
                disabled={isEntraLoading || isLoading}
                onClick={handleEntraSignIn}
                className="w-full py-3 px-4 rounded-xl text-sm font-semibold text-slate-800 dark:text-white bg-slate-50 hover:bg-slate-100 dark:bg-slate-800/90 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 transition-all flex items-center justify-center gap-2.5 shadow-sm disabled:opacity-50 cursor-pointer"
              >
                {isEntraLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-blue-500" />
                    <span>Connecting to Microsoft Entra ID...</span>
                  </>
                ) : (
                  <>
                    <svg width="17" height="17" viewBox="0 0 21 21" aria-hidden="true">
                      <rect x="1" y="1" width="9" height="9" fill="#f25022" />
                      <rect x="11" y="1" width="9" height="9" fill="#7fba00" />
                      <rect x="1" y="11" width="9" height="9" fill="#00a4ef" />
                      <rect x="11" y="11" width="9" height="9" fill="#ffb900" />
                    </svg>
                    <span>Continue with Microsoft Entra ID</span>
                  </>
                )}
              </button>

              <div className="relative flex items-center">
                <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
                <span className="shrink-0 mx-3 text-[11px] font-medium uppercase tracking-wider text-slate-400">
                  or
                </span>
                <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
              </div>

              {/* Email Verification */}
              <form onSubmit={handleRequestOtp} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Work Email
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      required
                      autoFocus
                      placeholder="name@company.com"
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 transition-all"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isLoading || isEntraLoading || !identifier.trim()}
                  className="w-full py-3 px-4 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 shadow-md shadow-blue-500/20 flex items-center justify-center gap-2 transition-all disabled:opacity-50 cursor-pointer"
                >
                  {isLoading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Sending code...</span>
                    </>
                  ) : (
                    <>
                      <span>Continue with Email</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>
              </form>
            </div>
          ) : (
            <form onSubmit={handleVerifyOtp} className="space-y-5">
              <div className="flex items-center justify-center gap-2">
                {otpDigits.map((digit, idx) => (
                  <input
                    key={idx}
                    ref={(el) => (otpInputRefs.current[idx] = el)}
                    type="text"
                    inputMode="numeric"
                    maxLength={1}
                    value={digit}
                    onChange={(e) => handleOtpChange(idx, e.target.value)}
                    onKeyDown={(e) => handleKeyDown(idx, e)}
                    className="w-11 h-13 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-center font-mono text-xl font-bold text-slate-900 dark:text-white focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/25 transition-all"
                  />
                ))}
              </div>

              {devOtpCode && (
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-600 dark:text-amber-300 text-xs flex items-center justify-between">
                  <span>
                    Code: <strong className="font-mono tracking-wider">{devOtpCode}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => setOtpDigits(devOtpCode.split(''))}
                    className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-[11px] cursor-pointer"
                  >
                    Auto-fill
                  </button>
                </div>
              )}

              <button
                type="submit"
                disabled={isLoading || otpDigits.some((d) => d === '')}
                className="w-full py-3 px-4 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 shadow-md shadow-blue-500/20 flex items-center justify-center gap-2 transition-all disabled:opacity-50 cursor-pointer"
              >
                {isLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Verifying...</span>
                  </>
                ) : (
                  <>
                    <span>Verify &amp; Sign In</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>

              <div className="flex items-center justify-between text-xs pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setStep('email');
                    setErrorMessage('');
                    setSuccessNotice('');
                  }}
                  className="inline-flex items-center gap-1 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white font-medium cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Use another account</span>
                </button>

                <button
                  type="button"
                  disabled={resendCountdown > 0 || isLoading}
                  onClick={handleResend}
                  className="font-semibold text-blue-600 dark:text-blue-400 hover:underline disabled:opacity-50 disabled:no-underline cursor-pointer"
                >
                  {resendCountdown > 0 ? `Resend in ${resendCountdown}s` : 'Resend code'}
                </button>
              </div>
            </form>
          )}
        </div>
      </main>

      {/* Minimal Footer */}
      <footer className="relative z-10 py-5 text-center text-[11px] text-slate-400 dark:text-slate-500 flex items-center justify-center gap-1.5">
        <Lock className="w-3 h-3 text-slate-400" />
        <span>HR Companion &bull; Enterprise Workforce Platform</span>
      </footer>
    </div>
  );
}
