import React from 'react';

/**
 * Crisp brand SVG logos for Data Sources, Messaging Channels, Vector DBs, LLMs, and Embedding Models.
 */
export default function ProviderLogo({ providerId, size = 36 }) {
  const boxStyle = { width: size, height: size };

  switch (providerId) {
    case 'google_drive':
      return (
        <div style={boxStyle} className="rounded-xl bg-slate-100 dark:bg-slate-800/90 border border-slate-200/80 dark:border-slate-700/80 flex items-center justify-center shrink-0 p-1.5">
          <svg viewBox="0 0 87.3 78" className="w-full h-full">
            <path d="m6.6 66.85 3.85 6.65c.8 1.4 1.95 2.5 3.3 3.3l13.75-23.8h-27.5c0 1.55.4 3.1 1.2 4.5z" fill="#0066da" />
            <path d="m43.65 25-13.75-23.8c-1.35.8-2.5 1.9-3.3 3.3l-25.4 44a9.06 9.06 0 0 0 -1.2 4.5h27.5z" fill="#00ac47" />
            <path d="m73.55 76.8c1.35-.8 2.5-1.9 3.3-3.3l1.6-2.75 7.65-13.25c.8-1.4 1.2-2.95 1.2-4.5h-27.502l5.852 11.5z" fill="#ea4335" />
            <path d="m43.65 25 13.75-23.8c-1.35-.8-2.9-1.2-4.5-1.2h-18.5c-1.6 0-3.15.45-4.5 1.2z" fill="#00832d" />
            <path d="m59.8 53h-32.3l-13.75 23.8c1.35.8 2.9 1.2 4.5 1.2h50.8c1.6 0 3.15-.45 4.5-1.2z" fill="#2684fc" />
            <path d="m73.4 26.5-12.7-22c-.8-1.4-1.95-2.5-3.3-3.3l-13.75 23.8 16.15 28h27.45c0-1.55-.4-3.1-1.2-4.5z" fill="#ffba00" />
          </svg>
        </div>
      );

    case 'aws_s3':
      return (
        <div style={boxStyle} className="rounded-xl bg-orange-500/10 border border-orange-500/20 flex items-center justify-center shrink-0 p-1.5">
          <svg viewBox="0 0 24 24" className="w-full h-full" fill="none">
            <path d="M12 2L4 5.5v13L12 22l8-3.5v-13L12 2z" fill="#E05243" fillOpacity="0.18" stroke="#E05243" strokeWidth="1.8" strokeLinejoin="round" />
            <path d="M4 5.5L12 9l8-3.5M12 9v13" stroke="#E05243" strokeWidth="1.8" strokeLinejoin="round" />
            <ellipse cx="12" cy="5.5" rx="3.5" ry="1.2" fill="#E05243" />
          </svg>
        </div>
      );

    case 'sharepoint':
      return (
        <div style={boxStyle} className="rounded-xl bg-teal-500/10 border border-teal-500/20 flex items-center justify-center shrink-0 p-1.5">
          <svg viewBox="0 0 24 24" className="w-full h-full">
            <circle cx="14.5" cy="8.5" r="5.5" fill="#036C70" />
            <circle cx="16.5" cy="15.5" r="4.5" fill="#1A9BA1" />
            <rect x="2.5" y="6.5" width="11" height="11" rx="2" fill="#038387" />
            <text x="8" y="14.5" textAnchor="middle" fill="#fff" fontSize="8" fontWeight="bold" fontFamily="sans-serif">S</text>
          </svg>
        </div>
      );

    case 'teams':
      return (
        <div style={boxStyle} className="rounded-xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center shrink-0 p-1.5">
          <svg viewBox="0 0 24 24" className="w-full h-full">
            <circle cx="17" cy="6.5" r="2.5" fill="#7B83EB" />
            <path d="M14 10h6a1.5 1.5 0 0 1 1.5 1.5v4a3 3 0 0 1-3 3H14v-8.5z" fill="#505AC9" />
            <rect x="2.5" y="6" width="12" height="12" rx="2" fill="#4B53BC" />
            <text x="8.5" y="14.5" textAnchor="middle" fill="#fff" fontSize="8" fontWeight="bold" fontFamily="sans-serif">T</text>
          </svg>
        </div>
      );

    case 'slack':
      return (
        <div style={boxStyle} className="rounded-xl bg-slate-100 dark:bg-slate-800/90 border border-slate-200/80 dark:border-slate-700/80 flex items-center justify-center shrink-0 p-1.5">
          <svg viewBox="0 0 24 24" className="w-full h-full">
            <path d="M6 15a2 2 0 1 1-2-2h2v2zm1 0a2 2 0 1 1 4 0v5a2 2 0 1 1-4 0v-5z" fill="#E01E5A" />
            <path d="M9 6a2 2 0 1 1 2-2v2H9zm0 1a2 2 0 1 1 0 4H4a2 2 0 1 1 0-4h5z" fill="#36C5F0" />
            <path d="M18 9a2 2 0 1 1 2 2h-2V9zm-1 0a2 2 0 1 1-4 0V4a2 2 0 1 1 4 0v5z" fill="#2EB67D" />
            <path d="M15 18a2 2 0 1 1-2 2v-2h2zm0-1a2 2 0 1 1 0-4h5a2 2 0 1 1 0 4h-5z" fill="#ECB22E" />
          </svg>
        </div>
      );

    case 'gchat':
      return (
        <div style={boxStyle} className="rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center shrink-0 p-1.5">
          <svg viewBox="0 0 24 24" className="w-full h-full">
            <path d="M4 5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H8l-4 4V5z" fill="#00AC47" />
            <path d="M7 8h10M7 12h7" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
          </svg>
        </div>
      );

    case 'pinecone':
      return (
        <div style={boxStyle} className="rounded-xl bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center shrink-0 p-1.5">
          <svg viewBox="0 0 24 24" className="w-full h-full" fill="none">
            <path d="M12 2L19 7v10l-7 5-7-5V7l7-5z" stroke="#06B6D4" strokeWidth="1.8" strokeLinejoin="round" />
            <path d="M12 6l4 3v6l-4 3-4-3V9l4-3z" fill="#06B6D4" fillOpacity="0.25" stroke="#06B6D4" strokeWidth="1.4" />
            <circle cx="12" cy="12" r="1.8" fill="#06B6D4" />
          </svg>
        </div>
      );

    case 'chroma':
      return (
        <div style={boxStyle} className="rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center shrink-0 p-1.5">
          <svg viewBox="0 0 24 24" className="w-full h-full" fill="none">
            <circle cx="9.5" cy="12" r="5" stroke="#F59E0B" strokeWidth="2.2" />
            <circle cx="14.5" cy="12" r="5" stroke="#3B82F6" strokeWidth="2.2" />
            <circle cx="12" cy="12" r="2" fill="#10B981" />
          </svg>
        </div>
      );

    case 'supabase':
      return (
        <div style={boxStyle} className="rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center shrink-0 p-1.5">
          <svg viewBox="0 0 24 24" className="w-full h-full">
            <path d="M13.5 21c-.5.7-1.6.3-1.6-.5v-7.5h7.6c.9 0 1.4 1 .8 1.7L13.5 21z" fill="#3ECF8E" />
            <path d="M10.5 3c.5-.7 1.6-.3 1.6.5V11H4.5c-.9 0-1.4-1-.8-1.7L10.5 3z" fill="#24B47E" />
          </svg>
        </div>
      );

    case 'gemini':
    case 'gemini_embed':
      return (
        <div style={boxStyle} className="rounded-xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center shrink-0 p-1.5">
          <svg viewBox="0 0 24 24" className="w-full h-full">
            <defs>
              <linearGradient id="gemGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#4285F4" />
                <stop offset="50%" stopColor="#9B72CB" />
                <stop offset="100%" stopColor="#D96570" />
              </linearGradient>
            </defs>
            <path d="M12 2C12 7.5 16.5 12 22 12C16.5 12 12 16.5 12 22C12 16.5 7.5 12 2 12C7.5 12 12 7.5 12 2Z" fill="url(#gemGrad)" />
          </svg>
        </div>
      );

    case 'openai':
    case 'openai_embed':
      return (
        <div style={boxStyle} className="rounded-xl bg-slate-900/5 dark:bg-white/10 border border-slate-200 dark:border-slate-700 flex items-center justify-center shrink-0 p-1.5">
          <svg viewBox="0 0 24 24" className="w-full h-full text-slate-900 dark:text-white" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 3a4.5 4.5 0 0 1 4.2 3 4.5 4.5 0 0 1 2.8 6.2 4.5 4.5 0 0 1-1.5 6.3 4.5 4.5 0 0 1-6.2 2.5A4.5 4.5 0 0 1 5.5 18a4.5 4.5 0 0 1-1.5-6.3A4.5 4.5 0 0 1 7.8 6 4.5 4.5 0 0 1 12 3z" />
            <circle cx="12" cy="12" r="2.5" />
          </svg>
        </div>
      );

    case 'claude':
      return (
        <div style={boxStyle} className="rounded-xl bg-orange-500/10 border border-orange-500/20 flex items-center justify-center shrink-0 p-1.5">
          <svg viewBox="0 0 24 24" className="w-full h-full" fill="none" stroke="#D97757" strokeWidth="2.1" strokeLinecap="round">
            <path d="M12 3v18M3 12h18M5.6 5.6l12.8 12.8M18.4 5.6L5.6 18.4" />
          </svg>
        </div>
      );

    case 'mistral':
    case 'mistral_embed':
      return (
        <div style={boxStyle} className="rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center shrink-0 p-1.5">
          <svg viewBox="0 0 24 24" className="w-full h-full">
            <rect x="3" y="4" width="4" height="4" fill="#F7D046" />
            <rect x="17" y="4" width="4" height="4" fill="#F7D046" />
            <rect x="3" y="8" width="8" height="4" fill="#F2A73B" />
            <rect x="13" y="8" width="8" height="4" fill="#F2A73B" />
            <rect x="3" y="12" width="18" height="4" fill="#EE792F" />
            <rect x="3" y="16" width="4" height="4" fill="#EB5829" />
            <rect x="10" y="16" width="4" height="4" fill="#EB5829" />
            <rect x="17" y="16" width="4" height="4" fill="#EB5829" />
          </svg>
        </div>
      );

    case 'openrouter':
      return (
        <div style={boxStyle} className="rounded-xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center shrink-0 p-1.5">
          <svg viewBox="0 0 24 24" className="w-full h-full" fill="none" stroke="#6366F1" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 12h6l4-6h6M10 12l4 6h6" />
            <circle cx="4" cy="12" r="2" fill="#6366F1" />
            <circle cx="20" cy="6" r="2" fill="#6366F1" />
            <circle cx="20" cy="18" r="2" fill="#6366F1" />
          </svg>
        </div>
      );

    case 'cohere_embed':
      return (
        <div style={boxStyle} className="rounded-xl bg-rose-500/10 border border-rose-500/20 flex items-center justify-center shrink-0 p-1.5">
          <svg viewBox="0 0 24 24" className="w-full h-full">
            <circle cx="9" cy="9" r="5" fill="#FF7759" />
            <circle cx="15" cy="15" r="4.5" fill="#39594D" />
            <circle cx="16" cy="8" r="3" fill="#D18EE2" />
          </svg>
        </div>
      );

    case 'jira':
      return (
        <div style={boxStyle} className="rounded-xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center shrink-0 p-1.5">
          <svg viewBox="0 0 24 24" className="w-full h-full">
            <path fill="#2684FF" d="M11.53 2c0 2.4 1.97 4.35 4.35 4.35h1.78v1.7c0 2.4 1.94 4.34 4.34 4.35V2.84a.84.84 0 0 0-.84-.84h-9.63Z" />
            <path fill="#0052CC" d="M6.77 6.8a4.362 4.362 0 0 0 4.34 4.34h1.8v1.72a4.362 4.362 0 0 0 4.34 4.34V7.63a.84.84 0 0 0-.83-.83H6.77Z" />
            <path fill="#2684FF" d="M2 11.6c0 2.4 1.95 4.34 4.35 4.35h1.78v1.71c0 2.4 1.94 4.34 4.34 4.34v-9.57a.84.84 0 0 0-.84-.84H2Z" />
          </svg>
        </div>
      );

    case 'servicenow':
      return (
        <div style={boxStyle} className="rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center shrink-0 p-1.5">
          <svg viewBox="0 0 24 24" className="w-full h-full">
            <circle cx="12" cy="12" r="9.5" fill="#293E40" />
            <circle cx="12" cy="12" r="5" fill="#81B5A1" />
            <circle cx="12" cy="13.2" r="2.6" fill="#293E40" />
          </svg>
        </div>
      );

    case 'freshservice':
      return (
        <div style={boxStyle} className="rounded-xl bg-teal-500/10 border border-teal-500/20 flex items-center justify-center shrink-0 p-1.5">
          <svg viewBox="0 0 24 24" className="w-full h-full">
            <path fill="#13B58F" d="M12 2.5C6.75 2.5 2.5 6.75 2.5 12v6.5A3 3 0 0 0 5.5 21.5H12c5.25 0 9.5-4.25 9.5-9.5S17.25 2.5 12 2.5Z" />
            <path fill="#FFFFFF" d="M8.5 12.2c0-2 1.5-3.5 3.5-3.5 1.8 0 3.2 1.2 3.4 2.9h-2.1c-.1-.6-.6-1-1.3-1-.8 0-1.4.7-1.4 1.6s.6 1.6 1.4 1.6c.7 0 1.2-.4 1.3-1h2.1c-.2 1.7-1.6 2.9-3.4 2.9-2 0-3.5-1.5-3.5-3.5Z" />
          </svg>
        </div>
      );

    case 'greythr':
      return (
        <div style={boxStyle} className="rounded-xl bg-violet-500/10 border border-violet-500/20 flex items-center justify-center shrink-0 p-1.5">
          <svg viewBox="0 0 24 24" className="w-full h-full">
            <rect x="2.5" y="2.5" width="19" height="19" rx="5" fill="#6D28D9" />
            <text x="12" y="15.5" textAnchor="middle" fill="#FFFFFF" fontSize="10" fontWeight="800" fontFamily="sans-serif">gH</text>
          </svg>
        </div>
      );

    case 'zoho_people':
      return (
        <div style={boxStyle} className="rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center shrink-0 p-1.5">
          <svg viewBox="0 0 24 24" className="w-full h-full">
            <rect x="2" y="5" width="9" height="9" rx="2" fill="#E42527" />
            <rect x="13" y="5" width="9" height="9" rx="2" fill="#089949" />
            <rect x="2" y="15" width="9" height="4.5" rx="1.5" fill="#226DB4" />
            <rect x="13" y="15" width="9" height="4.5" rx="1.5" fill="#F9B21D" />
          </svg>
        </div>
      );

    default:
      return (
        <div style={boxStyle} className="rounded-xl bg-slate-500/10 border border-slate-500/20 flex items-center justify-center shrink-0 text-xs font-bold text-slate-500">
          {String(providerId || '?').slice(0, 2).toUpperCase()}
        </div>
      );
  }
}
