import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Download,
  ExternalLink,
  Eye,
  FileQuestion,
  FileText,
  FolderPlus,
  Loader2,
  RefreshCw,
  Search,
  Send,
  Sparkles,
  ThumbsDown,
  Ticket,
  TrendingUp,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { getBackendBaseUrl } from '../../services/hostingerAuthService';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from 'recharts';

const TOPIC_RULES = [
  {
    id: 'leave',
    label: 'Leave & Holidays',
    color: '#6366f1',
    keywords: ['leave', 'pto', 'vacation', 'sick', 'maternity', 'paternity', 'comp off', 'comp-off', 'casual', 'earned', 'holiday', 'sabbatical'],
  },
  {
    id: 'payroll',
    label: 'Payroll, Tax & Payslips',
    color: '#8b5cf6',
    keywords: ['salary', 'payroll', 'payslip', 'tax', 'form 16', 'form16', 'tds', 'pf', 'epf', 'esi', 'bonus', 'increment', 'bank', 'account'],
  },
  {
    id: 'wfh',
    label: 'WFH & Attendance',
    color: '#0ea5e9',
    keywords: ['wfh', 'work from home', 'remote', 'hybrid', 'attendance', 'shift', 'timing', 'biometric', 'swipe', 'bench'],
  },
  {
    id: 'benefits',
    label: 'Benefits, Travel & Claims',
    color: '#10b981',
    keywords: ['insurance', 'medical', 'health', 'mediclaim', 'claim', 'reimbursement', 'travel', 'allowance', 'night shift', 'treat'],
  },
  {
    id: 'onboarding',
    label: 'Onboarding & Exit',
    color: '#f59e0b',
    keywords: ['onboarding', 'resign', 'notice', 'exit', 'relieving', 'fnf', 'probation', 'confirmation', 'appraisal', 'promotion'],
  },
  {
    id: 'it_access',
    label: 'IT, Access & Portals',
    color: '#ec4899',
    keywords: ['laptop', 'vpn', 'access', 'password', 'portal', 'greythr', 'login', 'software', 'id card', 'form1a', 'form1b', 'email'],
  },
];

function classifyQuestionTopic(question = '') {
  const q = String(question || '').toLowerCase();
  for (const rule of TOPIC_RULES) {
    if (rule.keywords.some((kw) => q.includes(kw))) {
      return rule;
    }
  }
  return { id: 'general', label: 'General HR Policies', color: '#64748b' };
}

function normalizeQuestionKey(question = '') {
  return String(question || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isNonPolicyNoise(question = '') {
  const clean = String(question || '').trim().toLowerCase();
  if (!clean) return true;
  if (/^(hi+|hellow?|hey+|hola|yo|thanks|thank you|thx|ok|okay|bye|good\s*(morning|afternoon|evening|night))[!.,?\s]*$/i.test(clean)) {
    return true;
  }
  if (clean.includes('pulling up the latest policy details')) {
    return true;
  }
  return false;
}

export default function PolicyGapsPage({
  logs = [],
  onSelectLog,
  onGoToSources,
  isAdmin = false,
}) {
  const { user, isHR } = useAuth();
  const canDraftPolicy = isAdmin || isHR;
  const activeTenantId = Number(user?.tenant_id || 1);

  const [searchTerm, setSearchTerm] = useState('');
  const [topicFilter, setTopicFilter] = useState('all');
  const [ticketFilter, setTicketFilter] = useState('all'); // 'all' | 'escalated' | 'unescalated'

  // Close the Gap Draft Assistant state
  const [draftModalItem, setDraftModalItem] = useState(null);
  const [isGeneratingDraft, setIsGeneratingDraft] = useState(false);
  const [draftFileName, setDraftFileName] = useState('');
  const [draftContent, setDraftContent] = useState('');
  const [draftModelUsed, setDraftModelUsed] = useState('');
  const [draftPreview, setDraftPreview] = useState(false);
  const [storageConnectors, setStorageConnectors] = useState([]);
  const [selectedConnectorId, setSelectedConnectorId] = useState('');
  const [targetFolderId, setTargetFolderId] = useState('');
  const [isPublishingDraft, setIsPublishingDraft] = useState(false);
  const [draftError, setDraftError] = useState('');
  const [publishResult, setPublishResult] = useState(null);

  const requestDraftGeneration = async (item) => {
    setIsGeneratingDraft(true);
    setDraftError('');
    try {
      const backendBase = getBackendBaseUrl();
      const sep = backendBase.includes('?') ? '&' : '?';
      const res = await fetch(`${backendBase}${sep}action=generate-policy-draft`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tenant_id: activeTenantId,
          question: item.question,
          topic: item.topic?.label || 'General HR Policies',
          occurrences: item.count || 1,
          sample_answer: item.sampleAnswer || '',
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to generate policy draft.');
      }
      setDraftFileName(data.fileName || 'FAQ-Policy-Addendum.md');
      setDraftContent(data.content || '');
      setDraftModelUsed(data.modelUsed || '');
    } catch (err) {
      setDraftError(err.message || 'Unable to generate draft.');
    } finally {
      setIsGeneratingDraft(false);
    }
  };

  const openDraftAssistant = async (item) => {
    setDraftModalItem(item);
    setDraftPreview(false);
    setPublishResult(null);
    setDraftError('');
    setDraftFileName('');
    setDraftContent('');
    setDraftModelUsed('');

    // Load connected SharePoint / Google Drive sources for this tenant
    try {
      const backendBase = getBackendBaseUrl();
      const sep = backendBase.includes('?') ? '&' : '?';
      const connRes = await fetch(`${backendBase}${sep}action=list-connectors&tenant_id=${encodeURIComponent(activeTenantId)}`);
      const connData = await connRes.json().catch(() => ({}));
      const eligible = (connData.connectors || []).filter((c) =>
        ['sharepoint', 'google_drive'].includes(c.provider)
      );
      setStorageConnectors(eligible);
      if (eligible.length > 0) {
        setSelectedConnectorId(String(eligible[0].id));
        setTargetFolderId(eligible[0].target_resource || 'root');
      } else {
        setSelectedConnectorId('');
        setTargetFolderId('');
      }
    } catch {
      setStorageConnectors([]);
    }

    await requestDraftGeneration(item);
  };

  const handlePublishDraft = async () => {
    if (!selectedConnectorId) {
      setDraftError('Please select a connected SharePoint or Google Drive source.');
      return;
    }
    if (!draftFileName.trim() || !draftContent.trim()) {
      setDraftError('File name and draft policy content are required.');
      return;
    }
    setIsPublishingDraft(true);
    setDraftError('');
    setPublishResult(null);
    try {
      const backendBase = getBackendBaseUrl();
      const sep = backendBase.includes('?') ? '&' : '?';
      const res = await fetch(`${backendBase}${sep}action=publish-policy-draft`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tenant_id: activeTenantId,
          connector_id: Number(selectedConnectorId),
          folder_id: targetFolderId.trim(),
          file_name: draftFileName.trim(),
          content: draftContent,
          question: draftModalItem?.question || '',
          actor_email: user?.email || '',
          actor_name: user?.full_name || 'HR Admin',
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to publish draft to knowledge base.');
      }
      const chosenConn = storageConnectors.find((c) => String(c.id) === String(selectedConnectorId));
      setPublishResult({
        file: data.file,
        syncResult: data.syncResult,
        provider: chosenConn?.provider || 'storage',
      });
    } catch (err) {
      setDraftError(err.message || 'Publish failed.');
    } finally {
      setIsPublishingDraft(false);
    }
  };

  const handleDownloadDraft = () => {
    if (!draftContent) return;
    const blob = new Blob([draftContent], { type: 'text/markdown;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = draftFileName.trim() || 'FAQ-Policy-Addendum.md';
    a.click();
    URL.revokeObjectURL(url);
  };

  const gapAnalysis = useMemo(() => {
    const gapRows = (logs || [])
      .filter((row) => {
        const q = row.cleanQuestion || row.rawQuestion;
        if (isNonPolicyNoise(q)) return false;
        return row.status === 'Insufficient Data' || row.feedback === 'not_helpful';
      })
      .map((row) => {
        const topic = classifyQuestionTopic(row.cleanQuestion || row.rawQuestion);
        return { ...row, gapTopic: topic };
      });

    const totalQueries = logs.length;
    const totalGaps = gapRows.length;
    const gapRate = totalQueries > 0 ? Math.round((totalGaps / totalQueries) * 100) : 0;
    const escalatedCount = gapRows.filter((r) => Boolean(r.jiraNumber || r.jiraUrl)).length;
    const negativeFeedbackCount = gapRows.filter((r) => r.feedback === 'not_helpful').length;

    // Group by topic for chart
    const topicMap = new Map();
    for (const r of gapRows) {
      const existing = topicMap.get(r.gapTopic.id) || {
        id: r.gapTopic.id,
        topic: r.gapTopic.label,
        color: r.gapTopic.color,
        count: 0,
        escalated: 0,
      };
      existing.count += 1;
      if (r.jiraNumber || r.jiraUrl) existing.escalated += 1;
      topicMap.set(r.gapTopic.id, existing);
    }
    const sortedTopics = Array.from(topicMap.values()).sort((a, b) => b.count - a.count);
    const topicChartData =
      sortedTopics.length > 8
        ? [
            ...sortedTopics.slice(0, 7),
            sortedTopics.slice(7).reduce(
              (acc, cur) => ({
                ...acc,
                count: acc.count + cur.count,
                escalated: acc.escalated + cur.escalated,
              }),
              { id: 'other', topic: 'Other Topics', color: '#94a3b8', count: 0, escalated: 0 }
            ),
          ]
        : sortedTopics;

    // Group recurring unanswered questions
    const recurringMap = new Map();
    for (const r of gapRows) {
      const key = normalizeQuestionKey(r.cleanQuestion || r.rawQuestion);
      if (!key || key.length < 4) continue;
      const existing = recurringMap.get(key) || {
        key,
        sampleQuestion: r.cleanQuestion || r.rawQuestion,
        topic: r.gapTopic,
        count: 0,
        employees: new Set(),
        latestAt: r.createdAt,
        jiraNumber: r.jiraNumber || null,
        latestRow: r,
      };
      existing.count += 1;
      if (r.name) existing.employees.add(r.name);
      if (new Date(r.createdAt) > new Date(existing.latestAt || 0)) {
        existing.latestAt = r.createdAt;
        existing.latestRow = r;
      }
      if (!existing.jiraNumber && r.jiraNumber) existing.jiraNumber = r.jiraNumber;
      recurringMap.set(key, existing);
    }
    const allRecurring = Array.from(recurringMap.values())
      .map((item) => ({ ...item, uniqueEmployees: item.employees.size }))
      .sort((a, b) => b.count - a.count || new Date(b.latestAt) - new Date(a.latestAt));

    const filteredRecurring =
      topicFilter === 'all'
        ? allRecurring
        : allRecurring.filter((item) => item.topic.id === topicFilter);

    const topRecurring = filteredRecurring.slice(0, 6);

    return {
      gapRows,
      totalQueries,
      totalGaps,
      gapRate,
      escalatedCount,
      negativeFeedbackCount,
      topicChartData,
      topRecurring,
    };
  }, [logs, topicFilter]);

  const filteredRows = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return gapAnalysis.gapRows.filter((row) => {
      if (topicFilter !== 'all' && row.gapTopic.id !== topicFilter) return false;
      const hasTicket = Boolean(row.jiraNumber || row.jiraUrl);
      if (ticketFilter === 'escalated' && !hasTicket) return false;
      if (ticketFilter === 'unescalated' && hasTicket) return false;
      if (!q) return true;
      return (
        String(row.cleanQuestion || '').toLowerCase().includes(q) ||
        String(row.name || '').toLowerCase().includes(q) ||
        String(row.gapTopic.label || '').toLowerCase().includes(q) ||
        String(row.jiraNumber || '').toLowerCase().includes(q)
      );
    });
  }, [gapAnalysis.gapRows, searchTerm, topicFilter, ticketFilter]);

  const handleExportCsv = () => {
    const headers = ['Time', 'Topic', 'Employee', 'Question', 'RAG Status', 'Feedback', 'JIRA Ticket'];
    const escape = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`;
    const csvRows = [
      headers.join(','),
      ...filteredRows.map((r) =>
        [
          r.createdAt ? new Date(r.createdAt).toLocaleString() : '',
          r.gapTopic.label,
          r.name,
          r.cleanQuestion,
          r.status || 'Insufficient Data',
          r.feedback || 'unrated',
          r.jiraNumber || '',
        ]
          .map(escape)
          .join(',')
      ),
    ];
    const blob = new Blob([csvRows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `policy-gaps-report-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5 animate-fadeIn">
      {/* Header Banner */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-sm">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
            <BookOpen className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white tracking-tight">
              Policy Gap Intelligence
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Unanswered and low-confidence employee questions clustered by HR topic so you know which policy documents to add or update.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredRows.length === 0}
            className="px-3.5 py-2 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Gap Report</span>
          </button>
          {isAdmin && typeof onGoToSources === 'function' && (
            <button
              type="button"
              onClick={onGoToSources}
              className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-500 shadow-sm flex items-center gap-1.5 cursor-pointer"
            >
              <FolderPlus className="w-3.5 h-3.5" />
              <span>Index Policy Docs</span>
            </button>
          )}
        </div>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
            <span>TOTAL KNOWLEDGE GAPS</span>
            <FileQuestion className="w-4 h-4 text-amber-500" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-black text-slate-900 dark:text-white">{gapAnalysis.totalGaps}</span>
            <span className="text-xs font-semibold text-amber-600 dark:text-amber-400">
              {gapAnalysis.gapRate}% of {gapAnalysis.totalQueries} queries
            </span>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
            <span>IMPACTED POLICY TOPICS</span>
            <TrendingUp className="w-4 h-4 text-indigo-500" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-black text-slate-900 dark:text-white">
              {gapAnalysis.topicChartData.length}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {gapAnalysis.topicChartData[0] ? `Top: ${gapAnalysis.topicChartData[0].topic}` : 'No gaps detected'}
            </span>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
            <span>ESCALATED TO TICKETS</span>
            <Ticket className="w-4 h-4 text-blue-500" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-black text-slate-900 dark:text-white">{gapAnalysis.escalatedCount}</span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {gapAnalysis.totalGaps - gapAnalysis.escalatedCount} without ticket
            </span>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
            <span>NEGATIVE FEEDBACK</span>
            <ThumbsDown className="w-4 h-4 text-rose-500" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-black text-slate-900 dark:text-white">
              {gapAnalysis.negativeFeedbackCount}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">Marked unhelpful by staff</span>
          </div>
        </div>
      </div>

      {/* Topic Breakdown Chart + Top Recurring Unanswered Questions */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
          <div className="flex items-start justify-between gap-2 mb-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Gaps by Policy Category</h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Click any bar or filter below to inspect unanswered questions in that topic
              </p>
            </div>
            {topicFilter !== 'all' && (
              <button
                type="button"
                onClick={() => setTopicFilter('all')}
                className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-indigo-50 text-indigo-600 hover:bg-indigo-100 dark:bg-indigo-950/60 dark:text-indigo-300 border border-indigo-200/70 dark:border-indigo-800 shrink-0 cursor-pointer"
              >
                Clear ×
              </button>
            )}
          </div>

          {gapAnalysis.topicChartData.length === 0 ? (
            <div className="h-56 flex items-center justify-center text-xs text-slate-400">
              No policy gaps recorded yet.
            </div>
          ) : (
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={gapAnalysis.topicChartData} layout="vertical" margin={{ left: 10, right: 20 }}>
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: '#94a3b8' }} />
                  <YAxis
                    type="category"
                    dataKey="topic"
                    width={140}
                    tick={{ fontSize: 11, fill: '#94a3b8' }}
                  />
                  <Tooltip
                    cursor={false}
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      border: '1px solid #1e293b',
                      borderRadius: '12px',
                      fontSize: '12px',
                      color: '#f8fafc',
                    }}
                    itemStyle={{ color: '#e2e8f0' }}
                    labelStyle={{ color: '#ffffff', fontWeight: 700 }}
                  />
                  <Bar
                    dataKey="count"
                    radius={[0, 6, 6, 0]}
                    cursor="pointer"
                    onClick={(entry) => {
                      if (entry?.id) setTopicFilter((prev) => (prev === entry.id ? 'all' : entry.id));
                    }}
                  >
                    {gapAnalysis.topicChartData.map((entry) => (
                      <Cell key={entry.id} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Top Recurring Unanswered Questions
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {topicFilter === 'all'
                  ? 'Prioritize adding documentation for these repeated employee requests'
                  : `Showing top recurring unanswered requests in ${
                      gapAnalysis.topicChartData.find((t) => t.id === topicFilter)?.topic || 'selected topic'
                    }`}
              </p>
            </div>
            {topicFilter !== 'all' && (() => {
              const activeTopic = gapAnalysis.topicChartData.find((t) => t.id === topicFilter);
              if (!activeTopic) return null;
              return (
                <span
                  className="px-2.5 py-1 rounded-full text-[11px] font-bold border shrink-0"
                  style={{
                    color: activeTopic.color,
                    borderColor: `${activeTopic.color}55`,
                    backgroundColor: `${activeTopic.color}14`,
                  }}
                >
                  {activeTopic.topic}
                </span>
              );
            })()}
          </div>

          {gapAnalysis.topRecurring.length === 0 ? (
            <div className="h-52 flex items-center justify-center text-xs text-slate-400">
              No recurring unanswered questions found.
            </div>
          ) : (
            <div className="space-y-2.5 max-h-[340px] overflow-y-auto pr-1">
              {gapAnalysis.topRecurring.map((item) => (
                <div
                  key={item.key}
                  onClick={() => onSelectLog?.(item.latestRow)}
                  className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 hover:border-indigo-400/50 transition-colors flex items-center justify-between gap-3 cursor-pointer"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 mb-1">
                      <span
                        className="px-2 py-0.5 rounded-full text-[10px] font-bold text-white"
                        style={{ backgroundColor: item.topic.color }}
                      >
                        {item.topic.label}
                      </span>
                      {item.jiraNumber && (
                        <span className="px-2 py-0.5 rounded-md bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 font-mono text-[10px] font-bold">
                          {item.jiraNumber}
                        </span>
                      )}
                    </div>
                    <p className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                      {item.sampleQuestion}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <div className="text-right">
                      <div className="text-xs font-extrabold text-indigo-600 dark:text-indigo-400">
                        {item.count}x asked
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {item.uniqueEmployees} {item.uniqueEmployees === 1 ? 'employee' : 'employees'}
                      </div>
                    </div>
                    {canDraftPolicy && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openDraftAssistant({
                            question: item.sampleQuestion,
                            topic: item.topic,
                            count: item.count,
                            uniqueEmployees: item.uniqueEmployees,
                            sampleAnswer: item.latestRow?.answer || '',
                          });
                        }}
                        className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-indigo-600 hover:bg-indigo-500 text-white shadow-sm flex items-center gap-1 cursor-pointer transition-colors"
                        title="Generate draft FAQ addendum and push to SharePoint / Google Drive"
                      >
                        <Sparkles className="w-3 h-3" />
                        <span>Close the Gap</span>
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Detailed Unanswered Queries Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-500" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              All Knowledge Gap Queries ({filteredRows.length})
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-60">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
              <input
                type="text"
                placeholder="Search question, employee, ticket..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-9 pr-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
              />
            </div>

            <select
              value={topicFilter}
              onChange={(e) => setTopicFilter(e.target.value)}
              className="px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300 focus:outline-none"
            >
              <option value="all">All Topics</option>
              {TOPIC_RULES.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label}
                </option>
              ))}
              <option value="general">General HR Policies</option>
            </select>

            <select
              value={ticketFilter}
              onChange={(e) => setTicketFilter(e.target.value)}
              className="px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300 focus:outline-none"
            >
              <option value="all">All Escalation States</option>
              <option value="escalated">With Ticket</option>
              <option value="unescalated">No Ticket Yet</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-950/80 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 uppercase tracking-wider text-[10px]">
                <th className="py-3 px-4 font-bold">Time</th>
                <th className="py-3 px-4 font-bold">Topic</th>
                <th className="py-3 px-4 font-bold">Employee</th>
                <th className="py-3 px-4 font-bold">Unanswered Question</th>
                <th className="py-3 px-4 font-bold">Reason</th>
                <th className="py-3 px-4 font-bold">Ticket</th>
                <th className="py-3 px-4 font-bold text-right">Inspect</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
              {filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400">
                    No matching knowledge gap queries found.
                  </td>
                </tr>
              ) : (
                filteredRows.slice(0, 100).map((row) => (
                  <tr key={row.id || row.executionId} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                    <td className="py-3 px-4 whitespace-nowrap text-[11px] text-slate-500 dark:text-slate-400">
                      {row.createdAt ? new Date(row.createdAt).toLocaleString() : '—'}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span
                        className="px-2 py-0.5 rounded-full text-[10px] font-bold text-white"
                        style={{ backgroundColor: row.gapTopic.color }}
                      >
                        {row.gapTopic.label}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-medium text-slate-800 dark:text-slate-200 whitespace-nowrap">
                      {row.name}
                    </td>
                    <td className="py-3 px-4 text-slate-700 dark:text-slate-300 max-w-md truncate" title={row.cleanQuestion}>
                      {row.cleanQuestion}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      {row.status === 'Insufficient Data' ? (
                        <span className="px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 text-[10px] font-semibold">
                          Insufficient Data
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20 text-[10px] font-semibold">
                          Marked Unhelpful
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      {row.jiraNumber ? (
                        <span className="px-2 py-0.5 rounded bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 font-mono text-[10px] font-bold">
                          {row.jiraNumber}
                        </span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        {canDraftPolicy && (
                          <button
                            type="button"
                            onClick={() =>
                              openDraftAssistant({
                                question: row.cleanQuestion || row.rawQuestion,
                                topic: row.gapTopic,
                                count: 1,
                                uniqueEmployees: 1,
                                sampleAnswer: row.answer || '',
                              })
                            }
                            className="px-2 py-1 rounded-lg text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-500/10 inline-flex items-center gap-1 transition-colors cursor-pointer"
                            title="Generate draft FAQ addendum to close this policy gap"
                          >
                            <Sparkles className="w-3.5 h-3.5" />
                            <span>Draft FAQ</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onSelectLog?.(row)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-indigo-500/10 transition-colors cursor-pointer"
                          title="View full query & AI response"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
      {/* Close the Gap Draft Assistant Modal */}
      {draftModalItem && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
            {/* Modal Header */}
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-indigo-600/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
                  <Sparkles className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                    &ldquo;Close the Gap&rdquo; Policy Draft Assistant
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Review, edit, and publish an HR FAQ addendum directly to SharePoint or Google Drive
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDraftModalItem(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-5 overflow-y-auto space-y-4 flex-1">
              {/* Unanswered Question Banner */}
              <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/20 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <span
                      className="px-2 py-0.5 rounded-full text-[10px] font-bold text-white"
                      style={{ backgroundColor: draftModalItem.topic?.color || '#64748b' }}
                    >
                      {draftModalItem.topic?.label || 'General HR Policies'}
                    </span>
                    <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                      Asked {draftModalItem.count}x ({draftModalItem.uniqueEmployees}{' '}
                      {draftModalItem.uniqueEmployees === 1 ? 'employee' : 'employees'})
                    </span>
                  </div>
                  <p className="text-xs font-bold text-slate-900 dark:text-white">
                    {draftModalItem.question}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => requestDraftGeneration(draftModalItem)}
                  disabled={isGeneratingDraft}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-amber-500/30 text-amber-700 dark:text-amber-300 hover:bg-amber-500/10 disabled:opacity-50 inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isGeneratingDraft ? 'animate-spin' : ''}`} />
                  <span>Regenerate</span>
                </button>
              </div>

              {draftError && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-600 dark:text-rose-400">
                  {draftError}
                </div>
              )}

              {publishResult && (
                <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-700 dark:text-emerald-300 flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <div className="font-bold">
                      Published &ldquo;{publishResult.file?.name}&rdquo; to{' '}
                      {publishResult.provider === 'sharepoint' ? 'Microsoft SharePoint' : 'Google Drive'}!
                    </div>
                    <div className="text-[11px] opacity-90">
                      {publishResult.syncResult?.message || 'Queued for knowledge base indexing.'}
                    </div>
                    {publishResult.file?.webViewLink && (
                      <a
                        href={publishResult.file.webViewLink}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-semibold underline"
                      >
                        <span>Open in {publishResult.provider === 'sharepoint' ? 'SharePoint' : 'Google Drive'}</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                </div>
              )}

              {/* Destination & File Name */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-5">
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Target Knowledge Source
                  </label>
                  {storageConnectors.length === 0 ? (
                    <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] text-slate-500">
                      <span>No SharePoint / Drive connected</span>
                      {typeof onGoToSources === 'function' && (
                        <button
                          type="button"
                          onClick={() => {
                            setDraftModalItem(null);
                            onGoToSources();
                          }}
                          className="text-indigo-600 dark:text-indigo-400 font-bold hover:underline cursor-pointer"
                        >
                          Connect
                        </button>
                      )}
                    </div>
                  ) : (
                    <select
                      value={selectedConnectorId}
                      onChange={(e) => {
                        const val = e.target.value;
                        setSelectedConnectorId(val);
                        const match = storageConnectors.find((c) => String(c.id) === val);
                        setTargetFolderId(match?.target_resource || 'root');
                      }}
                      className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                    >
                      {storageConnectors.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.provider === 'sharepoint' ? 'Microsoft SharePoint' : 'Google Drive'} — {c.config_summary || c.target_resource || 'Root'}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <div className="sm:col-span-4">
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Policy File Name
                  </label>
                  <input
                    type="text"
                    value={draftFileName}
                    onChange={(e) => setDraftFileName(e.target.value)}
                    placeholder="FAQ-Policy-Addendum.md"
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                  />
                </div>

                <div className="sm:col-span-3">
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Target Folder ID
                  </label>
                  <input
                    type="text"
                    value={targetFolderId}
                    onChange={(e) => setTargetFolderId(e.target.value)}
                    placeholder="root"
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                  />
                </div>
              </div>

              {/* Draft Editor / Preview */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <div className="flex items-center gap-2">
                    <FileText className="w-3.5 h-3.5 text-indigo-500" />
                    <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                      Draft Policy FAQ / Addendum
                    </span>
                    {draftModelUsed && (
                      <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-[10px] font-mono text-slate-500 dark:text-slate-400">
                        {draftModelUsed}
                      </span>
                    )}
                  </div>
                  <div className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setDraftPreview(false)}
                      className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                        !draftPreview
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                          : 'text-slate-500'
                      }`}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => setDraftPreview(true)}
                      className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                        draftPreview
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                          : 'text-slate-500'
                      }`}
                    >
                      Preview
                    </button>
                  </div>
                </div>

                {isGeneratingDraft ? (
                  <div className="h-64 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex flex-col items-center justify-center gap-2 text-xs text-slate-500">
                    <Loader2 className="w-5 h-5 animate-spin text-indigo-500" />
                    <span>Drafting policy addendum from employee question...</span>
                  </div>
                ) : draftPreview ? (
                  <div className="h-64 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 text-xs text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                    {draftContent}
                  </div>
                ) : (
                  <textarea
                    value={draftContent}
                    onChange={(e) => setDraftContent(e.target.value)}
                    rows={12}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3.5 text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                  />
                )}
              </div>
            </div>

            {/* Modal Footer */}
            <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={handleDownloadDraft}
                disabled={!draftContent || isGeneratingDraft}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download .md</span>
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setDraftModalItem(null)}
                  className="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handlePublishDraft}
                  disabled={isGeneratingDraft || isPublishingDraft || !selectedConnectorId || !draftContent.trim()}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 inline-flex items-center gap-1.5 shadow-sm cursor-pointer"
                >
                  {isPublishingDraft ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Send className="w-3.5 h-3.5" />
                  )}
                  <span>Approve &amp; Push to SharePoint / Drive</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
