import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Download,
  HelpCircle,
  TrendingUp,
  Ticket,
  ThumbsDown,
  AlertTriangle,
  Search,
  Filter,
  Eye,
  X,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Cell,
} from 'recharts';

const POLICY_TOPIC_RULES = [
  {
    topic: 'Relocation & Moving',
    keywords: ['relocat', 'moving', 'house shift', 'transfer allowance', 'shifting allowance'],
  },
  {
    topic: 'Leave & PTO Policy',
    keywords: ['leave', 'pto', 'vacation', 'sick', 'maternity', 'paternity', 'parental', 'bereavement', 'sabbatical', 'encash', 'carry forward', 'holiday', 'comp off', 'comp-off'],
  },
  {
    topic: 'Payroll, Payslip & Tax',
    keywords: ['payroll', 'salary', 'payslip', 'pay slip', 'tax', 'tds', 'form 16', 'form16', 'provident fund', 'pf ', 'epf', 'gratuity', 'bonus', 'variable pay', 'deduction', 'appraisal', 'increment', 'hike'],
  },
  {
    topic: 'Expense & Travel',
    keywords: ['reimburs', 'expense', 'travel', 'flight', 'hotel', 'per diem', 'cab', 'mileage', 'meal allowance', 'internet allowance', 'broadband', 'stipend'],
  },
  {
    topic: 'Health Insurance & Benefits',
    keywords: ['insurance', 'mediclaim', 'medical', 'health', 'dental', 'vision', 'dependent', 'hospital', 'wellness', 'esi', 'claim'],
  },
  {
    topic: 'Remote Work & Attendance',
    keywords: ['wfh', 'work from home', 'remote', 'hybrid', 'shift', 'attendance', 'biometric', 'login hour', 'flexi', 'overtime', 'working hour'],
  },
  {
    topic: 'Exit & Offboarding',
    keywords: ['exit', 'resign', 'notice period', 'buyout', 'fnf', 'full and final', 'relieving', 'experience letter', 'offboard', 'termination', 'severance'],
  },
  {
    topic: 'Onboarding & Probation',
    keywords: ['onboard', 'probation', 'confirmation', 'joining', 'background verification', 'bgv', 'id card', 'induction'],
  },
  {
    topic: 'IT, Access & Portals',
    keywords: ['greythr', 'greyt', 'portal', 'laptop', 'vpn', 'password', 'outlook', 'teams', 'software', 'access', 'hardware', 'asset', 'monitor', 'login'],
  },
  {
    topic: 'Learning & Upskilling',
    keywords: ['training', 'certif', 'course', 'tuition', 'conference', 'learning', 'upskill', 'udemy', 'coursera'],
  },
  {
    topic: 'Compliance & Conduct',
    keywords: ['posh', 'harassment', 'compliance', 'code of conduct', 'nda', 'moonlighting', 'grievance', 'disciplinary', 'ethics'],
  },
  {
    topic: 'Employee Directory & Contacts',
    keywords: ['phone number', 'contact number', 'mobile number', 'email id', 'directory', 'employee count', 'reporting manager'],
  },
  {
    topic: 'Bench, Projects & Grades',
    keywords: ['bench', 'grade', 'grades', 'project', 'mock', 'allocation'],
  },
];

const TOPIC_PALETTE = [
  {
    hex: '#ec4899',
    badge: 'bg-pink-500 text-white',
    pill: 'bg-pink-500/10 text-pink-700 dark:text-pink-300 border-pink-500/25',
  },
  {
    hex: '#6366f1',
    badge: 'bg-indigo-500 text-white',
    pill: 'bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border-indigo-500/25',
  },
  {
    hex: '#3b82f6',
    badge: 'bg-blue-500 text-white',
    pill: 'bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/25',
  },
  {
    hex: '#f59e0b',
    badge: 'bg-amber-500 text-slate-950',
    pill: 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/25',
  },
  {
    hex: '#10b981',
    badge: 'bg-emerald-500 text-white',
    pill: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25',
  },
  {
    hex: '#8b5cf6',
    badge: 'bg-violet-500 text-white',
    pill: 'bg-violet-500/10 text-violet-700 dark:text-violet-300 border-violet-500/25',
  },
  {
    hex: '#06b6d4',
    badge: 'bg-cyan-500 text-white',
    pill: 'bg-cyan-500/10 text-cyan-700 dark:text-cyan-300 border-cyan-500/25',
  },
  {
    hex: '#f43f5e',
    badge: 'bg-rose-500 text-white',
    pill: 'bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/25',
  },
];

function extractTopicLabel(question) {
  const raw = String(question || '').trim();
  const lower = ` ${raw.toLowerCase()} `;

  for (const rule of POLICY_TOPIC_RULES) {
    if (rule.keywords.some((kw) => lower.includes(kw))) {
      return rule.topic;
    }
  }

  return 'Other / Miscellaneous';
}

function normalizeQuestionKey(question) {
  return String(question || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export default function PolicyGapCard({ logs = [], theme = 'light', onSelectRow }) {
  const [searchQuery, setSearchQuery] = useState('');
  const [topicFilter, setTopicFilter] = useState('all');
  const [escalationFilter, setEscalationFilter] = useState('all');

  const isDark = theme === 'dark';

  const {
    gapLogs,
    totalQueries,
    gapPercentage,
    topicChartData,
    uniqueTopics,
    topTopicName,
    escalatedCount,
    withoutTicketCount,
    negativeFeedbackCount,
    recurringQuestions,
  } = useMemo(() => {
    const allLogs = logs || [];
    const gaps = allLogs
      .filter((item) => {
        const isInsuff = String(item.status || '').toLowerCase() === 'insufficient data';
        const isNotHelpful = String(item.feedback || '').toLowerCase().includes('not helpful');
        return isInsuff || isNotHelpful;
      })
      .map((item) => {
        const questionText = item.cleanQuestion || item.rawQuestion || 'Unlabeled query';
        return {
          ...item,
          topic: extractTopicLabel(questionText),
          questionText,
          employeeName: item.name || item.user_name || 'Employee',
          employeeEmail: item.user_email || item.email || '',
          isEscalated: Boolean(item.jiraNumber),
          isNegativeFeedback: String(item.feedback || '').toLowerCase().includes('not helpful'),
        };
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    const topicCounts = new Map();
    const recurringMap = new Map();
    let escalated = 0;
    let negative = 0;

    gaps.forEach((g) => {
      topicCounts.set(g.topic, (topicCounts.get(g.topic) || 0) + 1);
      if (g.isEscalated) escalated += 1;
      if (g.isNegativeFeedback) negative += 1;

      const qKey = normalizeQuestionKey(g.questionText) || g.topic.toLowerCase();
      const empKey = (g.employeeEmail || g.employeeName).toLowerCase();
      if (!recurringMap.has(qKey)) {
        recurringMap.set(qKey, {
          key: qKey,
          questionText: g.questionText,
          topic: g.topic,
          count: 0,
          employees: new Set(),
          jiraNumbers: new Set(),
          sampleLog: g,
        });
      }
      const rec = recurringMap.get(qKey);
      rec.count += 1;
      rec.employees.add(empKey);
      if (g.jiraNumber) rec.jiraNumbers.add(String(g.jiraNumber).trim().toUpperCase());
    });

    const chartData = Array.from(topicCounts.entries())
      .map(([topic, count]) => ({ topic, count }))
      .sort((a, b) => b.count - a.count);

    const recurring = Array.from(recurringMap.values())
      .map((r) => ({
        ...r,
        employeeCount: r.employees.size,
        jiraList: Array.from(r.jiraNumbers),
      }))
      .sort((a, b) => b.count - a.count || b.employeeCount - a.employeeCount);

    const pct = allLogs.length > 0 ? Math.round((gaps.length / allLogs.length) * 100) : 0;

    return {
      gapLogs: gaps,
      totalQueries: allLogs.length,
      gapPercentage: pct,
      topicChartData: chartData,
      uniqueTopics: chartData.map((d) => d.topic),
      topTopicName: chartData[0]?.topic || 'None',
      escalatedCount: escalated,
      withoutTicketCount: gaps.length - escalated,
      negativeFeedbackCount: negative,
      recurringQuestions: recurring,
    };
  }, [logs]);

  const visibleRecurring = useMemo(() => {
    const list =
      topicFilter === 'all'
        ? recurringQuestions
        : recurringQuestions.filter((item) => item.topic === topicFilter);
    return list.slice(0, 8);
  }, [recurringQuestions, topicFilter]);

  const filteredQueries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return gapLogs.filter((g) => {
      if (topicFilter !== 'all' && g.topic !== topicFilter) return false;
      if (escalationFilter === 'escalated' && !g.isEscalated) return false;
      if (escalationFilter === 'not_escalated' && g.isEscalated) return false;
      if (!q) return true;
      return (
        g.questionText.toLowerCase().includes(q) ||
        g.employeeName.toLowerCase().includes(q) ||
        g.employeeEmail.toLowerCase().includes(q) ||
        g.topic.toLowerCase().includes(q) ||
        String(g.jiraNumber || '').toLowerCase().includes(q)
      );
    });
  }, [gapLogs, searchQuery, topicFilter, escalationFilter]);

  const handleExportCsv = () => {
    const headers = ['Topic', 'Question', 'Employee', 'Email', 'Status', 'Feedback', 'JIRA Ticket', 'Created At'];
    const escape = (v) => {
      const str = String(v ?? '');
      const safe = /^[\s]*[=+\-@\t\r]/.test(str) ? `'${str}` : str;
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const rows = filteredQueries.map((g) => [
      escape(g.topic),
      escape(g.questionText),
      escape(g.employeeName),
      escape(g.employeeEmail),
      escape(g.status),
      escape(g.feedback || 'Unrated'),
      escape(g.jiraNumber || ''),
      escape(g.createdAt),
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `policy-gap-report-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const chartTopics = useMemo(() => {
    if (topicChartData.length <= 8) return topicChartData;
    return topicChartData.slice(0, 8);
  }, [topicChartData]);

  const topicColorMap = useMemo(() => {
    const map = new Map();
    topicChartData.forEach((entry, idx) => {
      map.set(entry.topic, TOPIC_PALETTE[idx % TOPIC_PALETTE.length]);
    });
    return map;
  }, [topicChartData]);

  const getTopicColors = (topic) => topicColorMap.get(topic) || TOPIC_PALETTE[0];

  return (
    <div className="space-y-5 animate-fadeIn">
      {/* 1. Header Card */}
      <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3.5 min-w-0">
          <div className="w-11 h-11 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
            <BookOpen className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
              Policy Gap Intelligence
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Unanswered and low-confidence employee questions clustered by HR topic so you know which policy documents to add or update.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          disabled={filteredQueries.length === 0}
          className="self-start sm:self-center inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 shadow-xs transition cursor-pointer disabled:opacity-50 shrink-0"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Export Gap Report</span>
        </button>
      </div>

      {/* 2. 4 KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            <span>Total Knowledge Gaps</span>
            <HelpCircle className="w-4 h-4 text-amber-500 shrink-0" />
          </div>
          <div className="mt-2 flex items-baseline gap-2 flex-wrap">
            <span className="text-2xl font-extrabold text-slate-900 dark:text-white">{gapLogs.length}</span>
            <span className="text-xs font-bold text-amber-600 dark:text-amber-400">
              {gapPercentage}% of {totalQueries} queries
            </span>
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            <span>Impacted Policy Topics</span>
            <TrendingUp className="w-4 h-4 text-indigo-500 shrink-0" />
          </div>
          <div className="mt-2 flex items-baseline gap-2 flex-wrap">
            <span className="text-2xl font-extrabold text-slate-900 dark:text-white">{uniqueTopics.length}</span>
            <span className="text-xs text-slate-500 dark:text-slate-400 truncate">
              Top: {topTopicName}
            </span>
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            <span>Escalated to Tickets</span>
            <Ticket className="w-4 h-4 text-blue-500 shrink-0" />
          </div>
          <div className="mt-2 flex items-baseline gap-2 flex-wrap">
            <span className="text-2xl font-extrabold text-slate-900 dark:text-white">{escalatedCount}</span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {withoutTicketCount} without ticket
            </span>
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            <span>Negative Feedback</span>
            <ThumbsDown className="w-4 h-4 text-rose-500 shrink-0" />
          </div>
          <div className="mt-2 flex items-baseline gap-2 flex-wrap">
            <span className="text-2xl font-extrabold text-slate-900 dark:text-white">{negativeFeedbackCount}</span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Marked unhelpful by staff
            </span>
          </div>
        </div>
      </div>

      {/* 3. Category Bar Chart & Top Recurring Questions */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Gaps by Policy Category */}
        <div className="lg:col-span-5 p-4 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col">
          <div className="flex items-start justify-between gap-2 mb-3">
            <div>
              <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                Gaps by Policy Category
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Click any bar or filter below to inspect unanswered questions in that topic
              </p>
            </div>
            {topicFilter !== 'all' && (
              <button
                type="button"
                onClick={() => setTopicFilter('all')}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-400 text-[11px] font-bold cursor-pointer shrink-0"
              >
                <span>Clear</span>
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          {chartTopics.length === 0 ? (
            <div className="flex-1 min-h-[260px] flex items-center justify-center text-xs text-slate-500 dark:text-slate-400">
              No policy gaps detected.
            </div>
          ) : (
            <div className="w-full h-[290px] sm:h-[320px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={chartTopics}
                  layout="vertical"
                  margin={{ top: 6, right: 20, left: 6, bottom: 6 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    horizontal={false}
                    stroke={isDark ? '#1e293b' : '#e2e8f0'}
                  />
                  <XAxis
                    type="number"
                    allowDecimals={false}
                    tick={{ fill: isDark ? '#94a3b8' : '#64748b', fontSize: 11 }}
                    axisLine={{ stroke: isDark ? '#334155' : '#cbd5e1' }}
                    tickLine={{ stroke: isDark ? '#334155' : '#cbd5e1' }}
                  />
                  <YAxis
                    type="category"
                    dataKey="topic"
                    width={130}
                    tick={{ fill: isDark ? '#cbd5e1' : '#475569', fontSize: 11 }}
                    axisLine={{ stroke: isDark ? '#334155' : '#cbd5e1' }}
                    tickLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: isDark ? 'rgba(148,163,184,0.08)' : 'rgba(148,163,184,0.12)' }}
                    contentStyle={{
                      backgroundColor: isDark ? '#0f172a' : '#ffffff',
                      borderColor: isDark ? '#334155' : '#e2e8f0',
                      borderRadius: '12px',
                      fontSize: '12px',
                    }}
                  />
                  <Bar
                    dataKey="count"
                    name="Unanswered Queries"
                    radius={[0, 8, 8, 0]}
                    barSize={24}
                    className="cursor-pointer"
                    onClick={(data) => {
                      if (data?.topic) {
                        setTopicFilter((prev) => (prev === data.topic ? 'all' : data.topic));
                      }
                    }}
                  >
                    {chartTopics.map((entry, idx) => (
                      <Cell
                        key={entry.topic}
                        fill={TOPIC_PALETTE[idx % TOPIC_PALETTE.length].hex}
                        fillOpacity={topicFilter === 'all' || topicFilter === entry.topic ? 1 : 0.35}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Right: Top Recurring Unanswered Questions */}
        <div className="lg:col-span-7 p-4 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col">
          <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                Top Recurring Unanswered Questions
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {topicFilter === 'all'
                  ? 'Prioritize adding documentation for these repeated employee requests'
                  : `Showing top recurring unanswered requests in ${topicFilter}`}
              </p>
            </div>
            {topicFilter !== 'all' && (
              <span className={`px-2.5 py-1 rounded-full text-[11px] font-bold border ${getTopicColors(topicFilter).pill}`}>
                {topicFilter}
              </span>
            )}
          </div>

          {visibleRecurring.length === 0 ? (
            <div className="flex-1 min-h-[200px] flex items-center justify-center text-xs text-slate-500 dark:text-slate-400">
              No unanswered questions recorded for this topic.
            </div>
          ) : (
            <div className="space-y-2.5 overflow-y-auto max-h-[320px] pr-1">
              {visibleRecurring.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => onSelectRow && onSelectRow(item.sampleLog)}
                  className="w-full text-left p-3.5 rounded-xl bg-slate-50/80 dark:bg-slate-950/60 hover:bg-slate-100/80 dark:hover:bg-slate-800/60 border border-slate-200/80 dark:border-slate-800 transition flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 cursor-pointer"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5 mb-1.5">
                      <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${getTopicColors(item.topic).badge}`}>
                        {item.topic}
                      </span>
                      {item.jiraList.map((key) => (
                        <span
                          key={key}
                          className="px-2 py-0.5 rounded-full text-[11px] font-mono font-bold bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/25"
                        >
                          {key}
                        </span>
                      ))}
                    </div>
                    <p className="text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-100 break-words">
                      {item.questionText}
                    </p>
                  </div>

                  <div className="text-left sm:text-right shrink-0">
                    <div className="text-xs font-extrabold text-blue-600 dark:text-blue-400">
                      {item.count}x asked
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {item.employeeCount} {item.employeeCount === 1 ? 'employee' : 'employees'}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* 4. All Knowledge Gap Queries Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
            <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
              All Knowledge Gap Queries ({filteredQueries.length})
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
            <div className="relative flex-1 sm:flex-initial">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search question, employee, ticket..."
                className="w-full sm:w-60 pl-8 pr-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
              />
            </div>

            <div className="relative inline-flex items-center flex-1 sm:flex-initial">
              <Filter className="w-3.5 h-3.5 absolute left-2.5 text-slate-400 pointer-events-none" />
              <select
                value={topicFilter}
                onChange={(e) => setTopicFilter(e.target.value)}
                aria-label="Filter by topic"
                className="w-full sm:w-auto pl-8 pr-6 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/30 cursor-pointer"
              >
                <option value="all">All Topics</option>
                {uniqueTopics.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>

            <select
              value={escalationFilter}
              onChange={(e) => setEscalationFilter(e.target.value)}
              aria-label="Filter by escalation state"
              className="flex-1 sm:flex-initial px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/30 cursor-pointer"
            >
              <option value="all">All Escalation States</option>
              <option value="escalated">Escalated to JIRA</option>
              <option value="not_escalated">No Ticket Created</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4 font-bold">Topic</th>
                <th className="py-3 px-4 font-bold">Employee</th>
                <th className="py-3 px-4 font-bold">Unanswered Question</th>
                <th className="py-3 px-4 font-bold">Ticket</th>
                <th className="py-3 px-4 font-bold">Date</th>
                <th className="py-3 px-4 font-bold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {filteredQueries.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-500 dark:text-slate-400">
                    No knowledge gap queries found matching your filters.
                  </td>
                </tr>
              ) : (
                filteredQueries.map((item) => (
                  <tr
                    key={item.id || `${item.createdAt}-${item.questionText}`}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span className={`px-2.5 py-1 rounded-full text-[11px] font-bold border ${getTopicColors(item.topic).pill}`}>
                        {item.topic}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">{item.employeeName}</div>
                      {item.employeeEmail && (
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">{item.employeeEmail}</div>
                      )}
                    </td>
                    <td className="py-3 px-4 max-w-md">
                      <p className="text-slate-800 dark:text-slate-200 line-clamp-2 break-words">{item.questionText}</p>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      {item.jiraNumber ? (
                        <span className="px-2 py-0.5 rounded-lg bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/25 font-mono font-bold">
                          {item.jiraNumber}
                        </span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap text-slate-500 dark:text-slate-400">
                      {new Date(item.createdAt).toLocaleDateString()}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      {onSelectRow && (
                        <button
                          type="button"
                          onClick={() => onSelectRow(item)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-blue-500/10 text-slate-700 hover:text-blue-600 dark:bg-slate-800 dark:text-slate-300 dark:hover:text-blue-400 font-semibold transition cursor-pointer"
                        >
                          <Eye className="w-3 h-3" />
                          <span>Inspect</span>
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
