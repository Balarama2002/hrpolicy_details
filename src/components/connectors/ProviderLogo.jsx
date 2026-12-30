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
        <div style={boxStyle} className="rounded-xl bg-[#E25444]/10 border border-[#E25444]/25 flex items-center justify-center shrink-0 p-1.5">
          <svg viewBox="0 0 24 24" className="w-full h-full">
            <path d="M5 6.5L12 3.5l7 3v11l-7 3-7-3v-11z" fill="#E25444" fillOpacity="0.14" />
            <path d="M6.5 7.2L12 9.6l5.5-2.4M6.5 7.2l5.5-2.4 5.5 2.4M6.5 7.2l1.2 10.6L12 19.6l4.3-1.8 1.2-10.6" stroke="#E25444" strokeWidth="1.7" strokeLinejoin="round" fill="none" />
            <ellipse cx="12" cy="7.2" rx="5.5" ry="1.8" fill="#E25444" fillOpacity="0.28" stroke="#E25444" strokeWidth="1.4" />
          </svg>
        </div>
      );

    case 'sharepoint':
      return (
        <div style={boxStyle} className="rounded-xl bg-[#038387]/10 border border-[#038387]/25 flex items-center justify-center shrink-0 p-1.5">
          <svg viewBox="0 0 24 24" className="w-full h-full">
            <circle cx="14.5" cy="7.5" r="5" fill="#036C70" />
            <circle cx="17.2" cy="13.8" r="4.2" fill="#1A9BA1" />
            <circle cx="13.5" cy="17.5" r="3.5" fill="#37C6D0" />
            <rect x="2" y="6.2" width="11.5" height="11.5" rx="2.2" fill="#038387" />
            <path d="M9.6 9.8c-.4-.3-1-.5-1.7-.5-1 0-1.7.5-1.7 1.3 0 .8.6 1.1 1.6 1.4.9.2 1.3.4 1.3.9 0 .5-.5.8-1.2.8-.7 0-1.3-.2-1.8-.6v1.2c.5.3 1.1.5 1.8.5 1.2 0 2.3-.5 2.3-1.9 0-1-.7-1.4-1.7-1.7-.8-.2-1.2-.4-1.2-.8 0-.4.4-.6.9-.6.5 0 1 .2 1.4.4V9.8z" fill="#fff" />
          </svg>
        </div>
      );

    case 'onedrive':
      return (
        <div style={boxStyle} className="rounded-xl bg-sky-500/10 border border-sky-500/20 flex items-center justify-center shrink-0 p-1.5">
          <svg viewBox="0 0 24 24" className="w-full h-full">
            <path d="M9.5 18h9a3.5 3.5 0 0 0 .5-6.96A5.5 5.5 0 0 0 8.3 9.2 4.5 4.5 0 0 0 9.5 18z" fill="#0078D4" />
          </svg>
        </div>
      );

    case 'dropbox':
      return (
        <div style={boxStyle} className="rounded-xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center shrink-0 p-1.5">
          <svg viewBox="0 0 24 24" className="w-full h-full">
            <path d="M7 4l5 3.2L7 10.4 2 7.2 7 4zm10 0l5 3.2-5 3.2-5-3.2L17 4zM2 13.6l5-3.2 5 3.2-5 3.2-5-3.2zm15-3.2l5 3.2-5 3.2-5-3.2 5-3.2zM7 17.8l5-3.2 5 3.2-5 3.2-5-3.2z" fill="#0061FF" />
          </svg>
        </div>
      );

    case 'box':
      return (
        <div style={boxStyle} className="rounded-xl bg-[#0061D5]/10 border border-[#0061D5]/25 flex items-center justify-center shrink-0 p-1">
          <svg viewBox="0 0 24 24" className="w-full h-full">
            <rect x="1.5" y="3.5" width="21" height="17" rx="5" fill="#0061D5" />
            <circle cx="7.4" cy="13.2" r="2.1" fill="none" stroke="#fff" strokeWidth="1.6" />
            <path d="M5.3 8.2v5" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" />
            <circle cx="12.2" cy="13.2" r="2.1" fill="none" stroke="#fff" strokeWidth="1.6" />
            <path d="M15.8 11.2l3 4M18.8 11.2l-3 4" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
        </div>
      );

    case 'sftp':
      return (
        <div style={boxStyle} className="rounded-xl bg-slate-700/10 border border-slate-500/25 flex items-center justify-center shrink-0 p-1.5">
          <svg viewBox="0 0 24 24" className="w-full h-full" fill="none">
            <rect x="3" y="4" width="18" height="16" rx="3" fill="#0F172A" />
            <path d="M7 9.5l3 2.5-3 2.5M11.5 14.5h4.5" stroke="#38BDF8" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            <circle cx="17.5" cy="8" r="2" fill="#22C55E" />
          </svg>
        </div>
      );

    case 'azure_blob':
      return (
        <div style={boxStyle} className="rounded-xl bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center shrink-0 p-1.5">
          <svg viewBox="0 0 24 24" className="w-full h-full" fill="none">
            <rect x="4" y="4" width="7" height="7" rx="1.5" fill="#0089D6" />
            <rect x="13" y="4" width="7" height="7" rx="1.5" fill="#38BDF8" />
            <rect x="4" y="13" width="7" height="7" rx="1.5" fill="#38BDF8" />
            <rect x="13" y="13" width="7" height="7" rx="1.5" fill="#0089D6" />
          </svg>
        </div>
      );

    case 'zendesk':
      return (
        <div style={boxStyle} className="rounded-xl bg-emerald-600/10 border border-emerald-600/20 flex items-center justify-center shrink-0 p-1.5">
          <svg viewBox="0 0 24 24" className="w-full h-full">
            <rect x="3" y="4" width="18" height="16" rx="4" fill="#03363D" />
            <text x="12" y="15.5" textAnchor="middle" fill="#fff" fontSize="9.5" fontWeight="bold" fontFamily="sans-serif">Z</text>
          </svg>
        </div>
      );

    case 'freshdesk':
      return (
        <div style={boxStyle} className="rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center shrink-0 p-1.5">
          <svg viewBox="0 0 24 24" className="w-full h-full">
            <rect x="3" y="4" width="18" height="16" rx="4" fill="#25C16F" />
            <text x="12" y="15.5" textAnchor="middle" fill="#fff" fontSize="8.5" fontWeight="bold" fontFamily="sans-serif">FD</text>
          </svg>
        </div>
      );

    case 'bamboohr':
      return (
        <div style={boxStyle} className="rounded-xl bg-lime-500/10 border border-lime-500/20 flex items-center justify-center shrink-0 p-1.5">
          <svg viewBox="0 0 24 24" className="w-full h-full">
            <rect x="3" y="4" width="18" height="16" rx="4" fill="#73C41D" />
            <text x="12" y="15.5" textAnchor="middle" fill="#fff" fontSize="8.5" fontWeight="bold" fontFamily="sans-serif">BH</text>
          </svg>
        </div>
      );

    case 'oracle_hcm':
      return (
        <div style={boxStyle} className="rounded-xl bg-red-500/10 border border-red-500/20 flex items-center justify-center shrink-0 p-1.5">
          <svg viewBox="0 0 24 24" className="w-full h-full">
            <rect x="3" y="4" width="18" height="16" rx="4" fill="#C74634" />
            <text x="12" y="15.5" textAnchor="middle" fill="#fff" fontSize="9.5" fontWeight="bold" fontFamily="sans-serif">O</text>
          </svg>
        </div>
      );

    case 'sap_successfactors':
      return (
        <div style={boxStyle} className="rounded-xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center shrink-0 p-1.5">
          <svg viewBox="0 0 24 24" className="w-full h-full">
            <rect x="3" y="4" width="18" height="16" rx="4" fill="#0FAAFF" />
            <text x="12" y="15" textAnchor="middle" fill="#fff" fontSize="7.5" fontWeight="bold" fontFamily="sans-serif">SAP</text>
          </svg>
        </div>
      );

    case 'workday':
      return (
        <div style={boxStyle} className="rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center shrink-0 p-1.5">
          <svg viewBox="0 0 24 24" className="w-full h-full">
            <rect x="3" y="4" width="18" height="16" rx="4" fill="#0875E1" />
            <text x="12" y="15.5" textAnchor="middle" fill="#fff" fontSize="8.5" fontWeight="bold" fontFamily="sans-serif">WD</text>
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
        <div style={boxStyle} className="rounded-xl bg-slate-900/5 dark:bg-white/10 border border-slate-200 dark:border-slate-700 flex items-center justify-center shrink-0 p-1.5">
          <svg viewBox="0 0 24 24" className="w-full h-full" fill="none">
            <path d="M12 2.5L4.5 7v10L12 21.5 19.5 17V7L12 2.5z" fill="#0F172A" />
            <path d="M12 5.5l4.2 3.2-4.2 2.5-4.2-2.5L12 5.5zM7.8 11.2l4.2 2.5 4.2-2.5M7.8 14.5l4.2 2.5 4.2-2.5" stroke="#38BDF8" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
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

    case 'mysql':
      return (
        <div style={boxStyle} className="rounded-xl bg-sky-500/10 border border-sky-500/20 flex items-center justify-center shrink-0 p-1.5">
          <svg viewBox="0 0 24 24" className="w-full h-full">
            <ellipse cx="12" cy="6.5" rx="7.5" ry="3" fill="#00758F" fillOpacity="0.2" stroke="#00758F" strokeWidth="1.6" />
            <path d="M4.5 6.5v11c0 1.66 3.36 3 7.5 3s7.5-1.34 7.5-3v-11" stroke="#00758F" strokeWidth="1.6" fill="none" />
            <path d="M4.5 12c0 1.66 3.36 3 7.5 3s7.5-1.34 7.5-3" stroke="#F29111" strokeWidth="1.6" fill="none" />
          </svg>
        </div>
      );

    case 'n8n':
      return (
        <div style={boxStyle} className="rounded-xl bg-rose-500/10 border border-rose-500/20 flex items-center justify-center shrink-0 p-1.5">
          <svg viewBox="0 0 24 24" className="w-full h-full">
            <circle cx="6" cy="12" r="2.2" fill="#EA4B71" />
            <circle cx="12" cy="7" r="2.2" fill="#EA4B71" />
            <circle cx="18" cy="12" r="2.2" fill="#EA4B71" />
            <circle cx="12" cy="17" r="2.2" fill="#EA4B71" />
            <path d="M8 10.5l2.5-2M13.5 8.5l2.5 2M8 13.5l2.5 2M13.5 15.5l2.5-2" stroke="#EA4B71" strokeWidth="1.5" strokeLinecap="round" />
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
          <svg viewBox="0 0 24 24" className="w-full h-full text-slate-900 dark:text-white" fill="currentColor">
            <path d="M22.28 9.82a5.98 5.98 0 0 0-.52-4.91 6.05 6.05 0 0 0-6.51-2.9A6.07 6.07 0 0 0 4.98 4.18a5.98 5.98 0 0 0-4 2.9 6.05 6.05 0 0 0 .74 7.1 5.98 5.98 0 0 0 .51 4.91 6.05 6.05 0 0 0 6.51 2.9A5.98 5.98 0 0 0 13.26 24a6.06 6.06 0 0 0 5.77-4.21 5.99 5.99 0 0 0 4-2.9 6.06 6.06 0 0 0-.75-7.07zM13.26 22.43a4.48 4.48 0 0 1-2.88-1.04l.14-.08 4.78-2.76a.79.79 0 0 0 .39-.68v-6.74l2.02 1.17a.07.07 0 0 1 .04.06v5.58a4.5 4.5 0 0 1-4.49 4.49zM3.6 18.3a4.47 4.47 0 0 1-.54-3.01l.14.08 4.78 2.76a.77.77 0 0 0 .78 0l5.84-3.37v2.33a.08.08 0 0 1-.03.06L9.74 19.95a4.5 4.5 0 0 1-6.14-1.65zM2.34 7.9a4.49 4.49 0 0 1 2.37-1.97V11.6a.77.77 0 0 0 .39.68l5.81 3.35-2.02 1.17a.08.08 0 0 1-.07 0l-4.83-2.79A4.5 4.5 0 0 1 2.34 7.9zm16.6 3.86L13.1 8.36l2.02-1.16a.08.08 0 0 1 .07 0l4.83 2.79a4.49 4.49 0 0 1-.68 8.1v-5.68a.79.79 0 0 0-.4-.65zm2.01-3.02l-.14-.08-4.77-2.78a.78.78 0 0 0-.79 0L9.41 9.23V6.9a.07.07 0 0 1 .03-.06l4.83-2.79a4.5 4.5 0 0 1 6.68 4.66zM8.31 12.86l-2.02-1.16a.08.08 0 0 1-.04-.06V6.07a4.5 4.5 0 0 1 7.38-3.45l-.14.08-4.78 2.76a.79.79 0 0 0-.4.68v6.72zm1.1-2.37L12 9l2.6 1.5v3L12 15l-2.6-1.5v-3z" />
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
