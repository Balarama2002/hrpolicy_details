import React, { useMemo, useState } from 'react';
import {
  FileWarning,
  ChevronDown,
  ChevronUp,
  Search,
  Ticket,
  Users,
  MessageSquareWarning,
  Eye,
  Sparkles,
} from 'lucide-react';

const POLICY_TOPIC_RULES = [
  {
    topic: 'Relocation & Moving Reimbursement',
    keywords: ['relocat', 'moving', 'house shift', 'transfer allowance', 'shifting allowance'],
  },
  {
    topic: 'Leave, PTO & Sabbatical Policy',
    keywords: ['leave', 'pto', 'vacation', 'sick', 'maternity', 'paternity', 'parental', 'bereavement', 'sabbatical', 'encash', 'carry forward', 'holiday', 'comp off', 'comp-off'],
  },
  {
    topic: 'Payroll, Payslip & Tax Deductions',
    keywords: ['payroll', 'salary', 'payslip', 'pay slip', 'tax', 'tds', 'form 16', 'form16', 'provident fund', 'pf ', 'epf', 'gratuity', 'bonus', 'variable pay', 'deduction', 'appraisal', 'increment', 'hike'],
  },
  {
    topic: 'Expense & Travel Reimbursement',
    keywords: ['reimburs', 'expense', 'travel', 'flight', 'hotel', 'per diem', 'cab', 'mileage', 'meal allowance', 'internet allowance', 'broadband', 'stipend'],
  },
  {
    topic: 'Health Insurance & Medical Benefits',
    keywords: ['insurance', 'mediclaim', 'medical', 'health', 'dental', 'vision', 'dependent', 'hospital', 'wellness', 'esi', 'claim'],
  },
  {
    topic: 'Remote Work, Hybrid & Attendance',
    keywords: ['wfh', 'work from home', 'remote', 'hybrid', 'shift', 'attendance', 'biometric', 'login hour', 'flexi', 'overtime', 'working hour'],
  },
  {
    topic: 'Exit, Notice Period & Offboarding',
    keywords: ['exit', 'resign', 'notice period', 'buyout', 'fnf', 'full and final', 'relieving', 'experience letter', 'offboard', 'termination', 'severance'],
  },
  {
    topic: 'Onboarding, Probation & Confirmation',
    keywords: ['onboard', 'probation', 'confirmation', 'joining', 'background verification', 'bgv', 'id card', 'induction'],
  },
  {
    topic: 'IT, Access & Equipment Support',
    keywords: ['laptop', 'vpn', 'password', 'outlook', 'teams', 'software', 'access', 'hardware', 'asset', 'monitor'],
  },
  {
    topic: 'Learning, Certification & Upskilling',
    keywords: ['training', 'certif', 'course', 'tuition', 'conference', 'learning', 'upskill', 'udemy', 'coursera'],
  },
  {
    topic: 'Code of Conduct, POSH & Compliance',
    keywords: ['posh', 'harassment', 'compliance', 'code of conduct', 'nda', 'moonlighting', 'grievance', 'disciplinary', 'ethics'],
  },
];

const STOP_WORDS = new Set([
  'what', 'whats', 'which', 'where', 'when', 'why', 'how', 'who', 'whom',
  'is', 'are', 'was', 'were', 'am', 'be', 'been', 'being',
  'do', 'does', 'did', 'can', 'could', 'would', 'should', 'will', 'shall', 'may', 'might',
  'the', 'a', 'an', 'and', 'or', 'but', 'if', 'in', 'on', 'at', 'to', 'for', 'of', 'with', 'from', 'by', 'about', 'as',
  'i', 'me', 'my', 'we', 'our', 'you', 'your', 'they', 'their', 'it', 'its', 'this', 'that', 'these', 'those',
  'any', 'some', 'all', 'please', 'tell', 'know', 'want', 'need', 'get', 'give', 'share', 'explain', 'help',
  'policy', 'policies', 'company', 'hr', 'agent', 'companion', 'detail', 'details', 'info', 'information', 'doc', 'document',
]);

function extractTopicLabel(question) {
  const raw = String(question || '').trim();
  const lower = ` ${raw.toLowerCase()} `;

  for (const rule of POLICY_TOPIC_RULES) {
    if (rule.keywords.some((kw) => lower.includes(kw))) {
      return rule.topic;
    }
  }

  // Dynamic fallback: extract meaningful keywords to cluster uncategorized gaps
  const words = raw
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));

  if (words.length === 0) {
    return 'General / Uncategorized Queries';
  }

  const keyPhrase = words
    .slice(0, 3)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');

  return keyPhrase;
}

export default function PolicyGapCard({ logs = [], periodLabel = 'Selected Period', onSelectRow }) {
  const [searchTerm, setSearchTerm] = useState('');
  const [expandedTopic, setExpandedTopic] = useState(null);
  const [showAll, setShowAll] = useState(false);

  const { totalInsufficient, uniqueEmployeesTotal, gaps } = useMemo(() => {
    const insufficientLogs = (logs || []).filter(
      (item) => String(item.status || '').toLowerCase() === 'insufficient data'
    );

    const topicMap = new Map();
    const overallEmployees = new Set();

    insufficientLogs.forEach((item) => {
      const topic = extractTopicLabel(item.cleanQuestion || item.rawQuestion);
      const empId = String(item.user_email || item.email || item.name || item.user_name || 'Unknown')
        .trim()
        .toLowerCase();
      overallEmployees.add(empId);

      if (!topicMap.has(topic)) {
        topicMap.set(topic, {
          topic,
          queries: [],
          employees: new Set(),
          jiraCount: 0,
          latestAt: item.createdAt || '',
        });
      }

      const entry = topicMap.get(topic);
      entry.queries.push(item);
      entry.employees.add(empId);
      if (item.jiraNumber) entry.jiraCount += 1;
      if (item.createdAt && (!entry.latestAt || new Date(item.createdAt) > new Date(entry.latestAt))) {
        entry.latestAt = item.createdAt;
      }
    });

    const sortedGaps = Array.from(topicMap.values())
      .map((g) => ({
        topic: g.topic,
        queryCount: g.queries.length,
        employeeCount: g.employees.size,
        jiraCount: g.jiraCount,
        latestAt: g.latestAt,
        queries: g.queries.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)),
      }))
      .sort((a, b) => b.queryCount - a.queryCount || b.employeeCount - a.employeeCount);

    return {
      totalInsufficient: insufficientLogs.length,
      uniqueEmployeesTotal: overallEmployees.size,
      gaps: sortedGaps,
    };
  }, [logs]);

  const filteredGaps = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return gaps;
    return gaps.filter(
      (g) =>
        g.topic.toLowerCase().includes(q) ||
        g.queries.some((item) => (item.cleanQuestion || '').toLowerCase().includes(q))
    );
  }, [gaps, searchTerm]);

  const visibleGaps = showAll ? filteredGaps : filteredGaps.slice(0, 6);
  const maxCount = gaps[0]?.queryCount || 1;
  const periodPhrase = periodLabel ? periodLabel.toLowerCase() : 'this period';

  return (
    <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden">
      {/* Header */}
      <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
              <FileWarning className="w-4 h-4" />
            </div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Policy Gap Dashboard — Top Unanswered Questions
            </h2>
            <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20">
              {totalInsufficient} Insufficient Data
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {totalInsufficient > 0
              ? `Grouped into ${gaps.length} policy topic${gaps.length === 1 ? '' : 's'} across ${uniqueEmployeesTotal} employee${uniqueEmployeesTotal === 1 ? '' : 's'} (${periodLabel}) — highlight missing or unclear docs.`
              : `All employee queries in ${periodLabel} had sufficient policy documentation.`}
          </p>
        </div>

        {gaps.length > 0 && (
          <div className="relative w-full md:w-64 shrink-0">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Filter policy gap topics..."
              className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-rose-500/30"
            />
          </div>
        )}
      </div>

      {/* Body */}
      <div className="p-4 sm:p-5">
        {filteredGaps.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400 flex flex-col items-center gap-2">
            <Sparkles className="w-5 h-5 text-emerald-500" />
            <span>
              {totalInsufficient === 0
                ? 'No Insufficient Data queries found in this time range.'
                : 'No policy gap topics match your filter.'}
            </span>
          </div>
        ) : (
          <div className="space-y-3">
            {visibleGaps.map((gap, idx) => {
              const isExpanded = expandedTopic === gap.topic;
              const pct = Math.max(8, Math.round((gap.queryCount / maxCount) * 100));
              const empWord = gap.employeeCount === 1 ? 'employee' : 'employees';
              const queryWord = gap.queryCount === 1 ? 'query' : 'queries';

              return (
                <div
                  key={gap.topic}
                  className="rounded-xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/50 overflow-hidden transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => setExpandedTopic(isExpanded ? null : gap.topic)}
                    className="w-full text-left p-3.5 sm:p-4 hover:bg-slate-100/70 dark:hover:bg-slate-900/70 transition cursor-pointer"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center justify-center w-5 h-5 rounded-md bg-rose-500/15 text-rose-600 dark:text-rose-400 text-[11px] font-bold shrink-0">
                            #{idx + 1}
                          </span>
                          <span className="text-sm font-bold text-slate-900 dark:text-white truncate">
                            {gap.topic}
                          </span>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/20">
                            No doc found
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                          <span className="font-semibold text-slate-900 dark:text-white">
                            {gap.employeeCount} {empWord}
                          </span>{' '}
                          asked about <span className="font-semibold">{gap.topic}</span> ({periodPhrase}) —{' '}
                          <span className="font-semibold text-rose-600 dark:text-rose-400">
                            {gap.queryCount} {queryWord}
                          </span>
                          {gap.jiraCount > 0 && (
                            <span className="text-slate-500 dark:text-slate-400">
                              {' '}• {gap.jiraCount} escalated to JIRA
                            </span>
                          )}
                        </p>
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                        <div className="flex items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400">
                          <span className="inline-flex items-center gap-1 font-semibold text-slate-700 dark:text-slate-200">
                            <Users className="w-3.5 h-3.5 text-blue-500" />
                            {gap.employeeCount}
                          </span>
                          <span className="inline-flex items-center gap-1 font-semibold text-rose-600 dark:text-rose-400">
                            <MessageSquareWarning className="w-3.5 h-3.5" />
                            {gap.queryCount}
                          </span>
                          {gap.jiraCount > 0 && (
                            <span className="inline-flex items-center gap-1 font-semibold text-amber-600 dark:text-amber-400">
                              <Ticket className="w-3.5 h-3.5" />
                              {gap.jiraCount}
                            </span>
                          )}
                        </div>
                        {isExpanded ? (
                          <ChevronUp className="w-4 h-4 text-slate-400" />
                        ) : (
                          <ChevronDown className="w-4 h-4 text-slate-400" />
                        )}
                      </div>
                    </div>

                    {/* Relative Gap Frequency Bar */}
                    <div className="mt-2.5 h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-rose-500 to-amber-500 transition-all duration-300"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </button>

                  {/* Expanded Drill-Down of Actual Unanswered Questions */}
                  {isExpanded && (
                    <div className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/90 divide-y divide-slate-100 dark:divide-slate-800/80">
                      {gap.queries.slice(0, 10).map((item) => (
                        <div
                          key={item.id || `${item.createdAt}-${item.cleanQuestion}`}
                          className="px-3.5 sm:px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="text-slate-800 dark:text-slate-200 font-medium break-words">
                              “{item.cleanQuestion || item.rawQuestion || 'Unlabeled query'}”
                            </p>
                            <div className="flex flex-wrap items-center gap-2 mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                              <span>{item.name || item.user_name || 'Employee'}</span>
                              <span>•</span>
                              <span>{new Date(item.createdAt).toLocaleDateString()}</span>
                              {item.jiraNumber && (
                                <>
                                  <span>•</span>
                                  <span className="inline-flex items-center gap-1 font-mono font-semibold text-amber-600 dark:text-amber-400">
                                    <Ticket className="w-3 h-3" />
                                    {item.jiraNumber}
                                  </span>
                                </>
                              )}
                            </div>
                          </div>
                          {onSelectRow && (
                            <button
                              type="button"
                              onClick={() => onSelectRow(item)}
                              className="self-start sm:self-center inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-blue-500/10 text-slate-700 hover:text-blue-600 dark:bg-slate-800 dark:text-slate-300 dark:hover:text-blue-400 font-semibold transition cursor-pointer shrink-0"
                            >
                              <Eye className="w-3 h-3" />
                              <span>Inspect</span>
                            </button>
                          )}
                        </div>
                      ))}
                      {gap.queries.length > 10 && (
                        <div className="px-4 py-2 text-[11px] text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-950/40">
                          Showing latest 10 of {gap.queries.length} queries in this topic.
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}

            {filteredGaps.length > 6 && (
              <div className="pt-1 flex justify-center">
                <button
                  type="button"
                  onClick={() => setShowAll((prev) => !prev)}
                  className="px-4 py-1.5 rounded-xl text-xs font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition cursor-pointer"
                >
                  {showAll ? 'Show Top 6 Topics' : `Show All ${filteredGaps.length} Topics`}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
