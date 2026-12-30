import React, { useState, useRef, useEffect } from 'react';
import {
  MessageSquare,
  X,
  Send,
  Sparkles,
  Bot,
  User,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  Trash2,
  Minimize2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const SAMPLE_PROMPTS = [
  'What is our annual leave & carry-forward policy?',
  'How do I claim travel or meal reimbursements?',
  'What health insurance benefits are provided?',
  'What is the remote work and attendance policy?',
];

function FormattedPolicyMessage({ text = '' }) {
  const lines = String(text || '').split('\n');
  return (
    <div className="space-y-1.5">
      {lines.map((rawLine, idx) => {
        const line = rawLine.trim();
        if (!line) return <div key={idx} className="h-1" />;

        // Section headers like "📌 Eligibility and Allocation:" or "Answer:" or "📄 Source:"
        if (/^(📌|📄|❓|💡|⚠️|✅)/.test(line) || /^(Answer|Source|Summary|Key Details):$/i.test(line)) {
          return (
            <div key={idx} className="font-bold text-slate-900 dark:text-white pt-1">
              {line}
            </div>
          );
        }

        // Bullet items "• Full-time employees: 16 leaves..."
        if (/^[•\-*]\s+/.test(line)) {
          const content = line.replace(/^[•\-*]\s+/, '');
          const colonIdx = content.indexOf(':');
          if (colonIdx > 0 && colonIdx < 40) {
            const label = content.slice(0, colonIdx + 1);
            const rest = content.slice(colonIdx + 1);
            return (
              <div key={idx} className="flex items-start gap-1.5 pl-1.5">
                <span className="text-indigo-500 mt-0.5 shrink-0">•</span>
                <span>
                  <strong className="font-semibold text-slate-800 dark:text-slate-100">{label}</strong>
                  {rest}
                </span>
              </div>
            );
          }
          return (
            <div key={idx} className="flex items-start gap-1.5 pl-1.5">
              <span className="text-indigo-500 mt-0.5 shrink-0">•</span>
              <span>{content}</span>
            </div>
          );
        }

        return <p key={idx}>{line}</p>;
      })}
    </div>
  );
}

export default function TestCompanionWidget() {
  const { user, testSandboxChat } = useAuth();
  const [isOpen, setIsOpen] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const defaultWelcome =
    user?.welcome_message ||
    'Hi! Ask any HR policy question to verify your synced company documents before employees ask in Teams or Slack.';
  const [messages, setMessages] = useState([
    {
      id: 'welcome',
      role: 'assistant',
      text: defaultWelcome,
      timestamp: new Date().toISOString(),
    },
  ]);

  useEffect(() => {
    setMessages((prev) =>
      prev.length === 1 && prev[0].id === 'welcome'
        ? [{ ...prev[0], text: defaultWelcome }]
        : prev
    );
  }, [defaultWelcome]);

  const messagesEndRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    if (isOpen && !isMinimized) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
      inputRef.current?.focus();
    }
  }, [messages, isOpen, isMinimized]);

  const handleSend = async (customText) => {
    const question = (typeof customText === 'string' ? customText : input).trim();
    if (!question || loading) return;

    const userMsg = {
      id: `user-${Date.now()}`,
      role: 'user',
      text: question,
      timestamp: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, userMsg]);
    if (typeof customText !== 'string') setInput('');
    setLoading(true);

    try {
      const tenantId = Number(user?.tenant_id || 1);
      const userName = user?.full_name || user?.name || user?.email || 'HR Admin';
      const userEmail = user?.email || '';
      const res = await testSandboxChat(question, tenantId, userName, userEmail);
      const botMsg = {
        id: `bot-${Date.now()}`,
        role: 'assistant',
        text: res?.answer || res?.raw || 'No policy answer was returned.',
        isSufficient: res?.isSufficient,
        workflowId: res?.workflowId,
        timestamp: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, botMsg]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'assistant',
          text: err?.message || 'Unable to retrieve a policy answer right now. Please try again.',
          isError: true,
          timestamp: new Date().toISOString(),
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleClear = () => {
    setMessages([
      {
        id: 'welcome',
        role: 'assistant',
        text: defaultWelcome,
        timestamp: new Date().toISOString(),
      },
    ]);
  };

  if (!isOpen) {
    return (
      <button
        type="button"
        onClick={() => {
          setIsOpen(true);
          setIsMinimized(false);
        }}
        className="fixed bottom-6 right-6 z-40 flex items-center gap-2.5 px-4 py-3 rounded-full bg-gradient-to-r from-indigo-600 via-blue-600 to-violet-600 text-white font-semibold text-sm shadow-xl shadow-indigo-500/30 hover:shadow-2xl hover:scale-[1.03] active:scale-[0.98] transition-all border border-white/20"
        title="Test HR Companion Sandbox"
      >
        <div className="relative flex items-center justify-center w-6 h-6 rounded-full bg-white/20">
          <Sparkles className="w-3.5 h-3.5 text-white" />
        </div>
        <span>Test HR Companion</span>
        <span className="px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider rounded bg-white/20 text-white">
          Sandbox
        </span>
      </button>
    );
  }

  return (
    <div
      className={`fixed bottom-5 right-5 z-50 w-[400px] max-w-[calc(100vw-2rem)] bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-700/80 flex flex-col overflow-hidden transition-all duration-200 ${
        isMinimized ? 'h-[60px]' : 'h-[580px] max-h-[calc(100vh-3rem)]'
      }`}
    >
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 bg-gradient-to-r from-indigo-600 via-blue-600 to-violet-600 text-white shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          {user?.logo_url ? (
            <img
              key="widget-logo-img"
              src={user.logo_url}
              alt={user?.bot_display_name || 'Logo'}
              className="w-8 h-8 rounded-xl object-contain bg-white p-0.5 shrink-0"
            />
          ) : (
            <div key="widget-logo-fallback" className="w-8 h-8 rounded-xl bg-white/20 backdrop-blur flex items-center justify-center shrink-0">
              <Bot className="w-4 h-4 text-white" />
            </div>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h3 className="text-sm font-bold truncate">{user?.bot_display_name || 'Test HR Companion'}</h3>
              <span className="px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider rounded bg-white/20">
                Sandbox
              </span>
            </div>
            <p className="text-[11px] text-blue-100 truncate">
              {user?.tenant_name || 'Workspace'} Policy Assistant
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {!isMinimized && (
            <button
              type="button"
              onClick={handleClear}
              className="p-1.5 rounded-lg hover:bg-white/15 text-white/85 hover:text-white transition-colors"
              title="Clear conversation"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setIsMinimized((m) => !m)}
            className="p-1.5 rounded-lg hover:bg-white/15 text-white/85 hover:text-white transition-colors"
            title={isMinimized ? 'Expand' : 'Minimize'}
          >
            {isMinimized ? <MessageSquare className="w-3.5 h-3.5" /> : <Minimize2 className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => setIsOpen(false)}
            className="p-1.5 rounded-lg hover:bg-white/15 text-white/85 hover:text-white transition-colors"
            title="Close sandbox"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {!isMinimized && (
        <>
          {/* Messages */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50/70 dark:bg-slate-950/50">
            {messages.map((msg) => {
              const isUser = msg.role === 'user';
              return (
                <div
                  key={msg.id}
                  className={`flex gap-2.5 ${isUser ? 'justify-end' : 'justify-start'}`}
                >
                  {!isUser && (
                    <div className="w-7 h-7 rounded-lg bg-indigo-100 dark:bg-indigo-900/50 text-indigo-600 dark:text-indigo-300 flex items-center justify-center shrink-0 mt-0.5">
                      <Bot className="w-4 h-4" />
                    </div>
                  )}
                  <div
                    className={`max-w-[82%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed shadow-sm ${
                      isUser
                        ? 'bg-indigo-600 text-white rounded-br-sm'
                        : msg.isError
                        ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 rounded-bl-sm'
                        : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200/80 dark:border-slate-700 rounded-bl-sm'
                    }`}
                  >
                    {!isUser && typeof msg.isSufficient === 'boolean' && (
                      <div className="mb-1.5 flex items-center gap-1.5">
                        {msg.isSufficient ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800">
                            <CheckCircle2 className="w-3 h-3" />
                            Policy Found
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800">
                            <AlertTriangle className="w-3 h-3" />
                            Needs HR Review
                          </span>
                        )}
                      </div>
                    )}
                    {isUser || msg.isError ? (
                      <div className="whitespace-pre-wrap break-words">{msg.text}</div>
                    ) : (
                      <FormattedPolicyMessage text={msg.text} />
                    )}
                  </div>
                  {isUser && (
                    <div className="w-7 h-7 rounded-lg bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0 mt-0.5">
                      <User className="w-3.5 h-3.5" />
                    </div>
                  )}
                </div>
              );
            })}

            {loading && (
              <div className="flex gap-2.5 justify-start">
                <div className="w-7 h-7 rounded-lg bg-indigo-100 dark:bg-indigo-900/50 text-indigo-600 dark:text-indigo-300 flex items-center justify-center shrink-0">
                  <Bot className="w-4 h-4" />
                </div>
                <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-2xl rounded-bl-sm px-3.5 py-2.5 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-600" />
                  Checking company HR policies...
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Sample prompts */}
          {messages.length <= 2 && !loading && (
            <div className="px-3 py-2 bg-white dark:bg-slate-900 border-t border-slate-100 dark:border-slate-800 flex flex-wrap gap-1.5">
              {SAMPLE_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => handleSend(prompt)}
                  className="text-[11px] px-2.5 py-1 rounded-full bg-slate-100 hover:bg-indigo-50 text-slate-600 hover:text-indigo-700 dark:bg-slate-800 dark:hover:bg-indigo-950/60 dark:text-slate-300 dark:hover:text-indigo-300 border border-slate-200/80 dark:border-slate-700 transition-colors text-left truncate max-w-full"
                >
                  {prompt}
                </button>
              ))}
            </div>
          )}

          {/* Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSend();
            }}
            className="p-3 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2 shrink-0"
          >
            <input
              ref={inputRef}
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask an HR policy question..."
              disabled={loading}
              className="flex-1 px-3.5 py-2 text-xs rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 placeholder-slate-400 border border-transparent focus:border-indigo-500 focus:bg-white dark:focus:bg-slate-900 focus:outline-none transition-all"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="p-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-45 disabled:hover:bg-indigo-600 text-white transition-colors shrink-0"
              title="Send test query"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </>
      )}
    </div>
  );
}
