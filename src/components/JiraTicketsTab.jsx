import React, { useEffect, useMemo, useState } from 'react';
import {
  Ticket,
  Search,
  ExternalLink,
  RefreshCw,
  User,
  Clock,
  CheckCircle2,
  AlertCircle,
  Eye,
  Filter,
  MessageSquare,
} from 'lucide-react';
import { fetchJiraTicketStatuses } from '../services/n8nApi';

function getStatusBadgeClasses(category, statusName) {
  const lower = String(statusName || '').toLowerCase();
  if (category === 'done' || lower.includes('done') || lower.includes('resolved') || lower.includes('closed')) {
    return 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30';
  }
  if (category === 'indeterminate' || lower.includes('progress') || lower.includes('review')) {
    return 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/30';
  }
  return 'bg-blue-500/10 text-blue-700 dark:text-blue-400 border-blue-500/30';
}

export default function JiraTicketsTab({ logs = [], onSelectRow }) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [liveStatuses, setLiveStatuses] = useState({});
  const [jiraApiConfigured, setJiraApiConfigured] = useState(false);
  const [isRefreshingStatuses, setIsRefreshingStatuses] = useState(false);

  const ticketRows = useMemo(() => {
    return (logs || [])
      .filter((item) => Boolean(item.jiraNumber))
      .map((item) => {
        const key = String(item.jiraNumber).trim().toUpperCase();
        const live = liveStatuses[key];
        const statusName = live?.name || item.jiraStatus || 'Created / Open';
        const statusCategory = live?.category || 'new';
        const comments = Array.isArray(live?.comments) ? live.comments : [];
        const lastComment = live?.lastComment || (comments.length > 0 ? comments[comments.length - 1] : null);
        return {
          ...item,
          jiraKey: key,
          createdBy: item.name || item.user_name || 'Unknown Employee',
          createdByEmail: item.user_email || item.email || '',
          ticketStatus: statusName,
          ticketCategory: statusCategory,
          jiraAssignee: live?.assignee || null,
          jiraComments: comments,
          lastJiraComment: lastComment,
        };
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [logs, liveStatuses]);

  const loadStatuses = async () => {
    const keys = ticketRows.map((t) => t.jiraKey);
    if (keys.length === 0) return;
    setIsRefreshingStatuses(true);
    try {
      const res = await fetchJiraTicketStatuses(keys);
      setJiraApiConfigured(Boolean(res.configured));
      if (res.statuses && Object.keys(res.statuses).length > 0) {
        setLiveStatuses(res.statuses);
      }
    } finally {
      setIsRefreshingStatuses(false);
    }
  };

  useEffect(() => {
    loadStatuses();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ticketRows.length]);

  const uniqueStatuses = useMemo(() => {
    return Array.from(new Set(ticketRows.map((t) => t.ticketStatus))).sort();
  }, [ticketRows]);

  const filteredTickets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return ticketRows.filter((t) => {
      if (statusFilter !== 'all' && t.ticketStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        t.jiraKey.toLowerCase().includes(q) ||
        t.createdBy.toLowerCase().includes(q) ||
        t.createdByEmail.toLowerCase().includes(q) ||
        (t.cleanQuestion || '').toLowerCase().includes(q)
      );
    });
  }, [ticketRows, searchQuery, statusFilter]);

  const summary = useMemo(() => {
    const uniqueCreators = new Set(ticketRows.map((t) => t.createdBy.toLowerCase())).size;
    const resolvedCount = ticketRows.filter((t) => {
      const s = t.ticketStatus.toLowerCase();
      return t.ticketCategory === 'done' || s.includes('done') || s.includes('resolved') || s.includes('closed');
    }).length;
    const openCount = ticketRows.length - resolvedCount;
    return {
      total: ticketRows.length,
      uniqueCreators,
      openCount,
      resolvedCount,
    };
  }, [ticketRows]);

  return (
    <div className="space-y-5 animate-fadeIn">
      {/* KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
            <span>Total JIRA Tickets</span>
            <Ticket className="w-4 h-4 text-amber-500" />
          </div>
          <div className="mt-2 text-2xl font-extrabold text-slate-900 dark:text-white">{summary.total}</div>
          <div className="mt-1 text-[11px] text-slate-500">Escalated from HR Agent</div>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
            <span>Unique Creators</span>
            <User className="w-4 h-4 text-blue-500" />
          </div>
          <div className="mt-2 text-2xl font-extrabold text-slate-900 dark:text-white">{summary.uniqueCreators}</div>
          <div className="mt-1 text-[11px] text-slate-500">Employees who raised tickets</div>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
            <span>Open / In Progress</span>
            <AlertCircle className="w-4 h-4 text-indigo-500" />
          </div>
          <div className="mt-2 text-2xl font-extrabold text-slate-900 dark:text-white">{summary.openCount}</div>
          <div className="mt-1 text-[11px] text-slate-500">Active HR follow-up items</div>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
            <span>Resolved / Done</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="mt-2 text-2xl font-extrabold text-slate-900 dark:text-white">{summary.resolvedCount}</div>
          <div className="mt-1 text-[11px] text-slate-500">
            {jiraApiConfigured ? 'Synced live from Jira Cloud' : 'Configure JIRA_API_TOKEN for live sync'}
          </div>
        </div>
      </div>

      {/* Main Tickets Table Card */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Ticket className="w-4 h-4 text-amber-500" />
              <span>JIRA Escalation Tickets</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              All JIRA tickets created via the HR Agent, creator identity, and current ticket status.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search key, creator, question..."
                className="pl-8 pr-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/30 w-56"
              />
            </div>

            <div className="relative inline-flex items-center">
              <Filter className="w-3.5 h-3.5 absolute left-2.5 text-slate-400 pointer-events-none" />
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="pl-8 pr-6 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/30 cursor-pointer"
              >
                <option value="all">All Statuses</option>
                {uniqueStatuses.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={loadStatuses}
              disabled={isRefreshingStatuses}
              className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
              title="Refresh live Jira ticket statuses"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingStatuses ? 'animate-spin' : ''}`} />
              <span>Sync Status</span>
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4 font-bold">Ticket Key</th>
                <th className="py-3 px-4 font-bold">Created By</th>
                <th className="py-3 px-4 font-bold">Employee Query</th>
                <th className="py-3 px-4 font-bold">Status</th>
                <th className="py-3 px-4 font-bold">Latest HR / Jira Comment</th>
                <th className="py-3 px-4 font-bold">Created At</th>
                <th className="py-3 px-4 font-bold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {filteredTickets.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-500 dark:text-slate-400">
                    No JIRA tickets found matching your filters.
                  </td>
                </tr>
              ) : (
                filteredTickets.map((ticket) => (
                  <tr
                    key={`${ticket.jiraKey}-${ticket.id || ticket.createdAt}`}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-3 px-4 whitespace-nowrap">
                      {ticket.jiraUrl ? (
                        <a
                          href={ticket.jiraUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/30 font-mono font-bold hover:bg-amber-500/20 transition"
                        >
                          <Ticket className="w-3 h-3" />
                          <span>{ticket.jiraKey}</span>
                          <ExternalLink className="w-3 h-3 opacity-75" />
                        </a>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 font-mono font-bold text-slate-700 dark:text-slate-200">
                          {ticket.jiraKey}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">{ticket.createdBy}</div>
                      {ticket.createdByEmail && (
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">{ticket.createdByEmail}</div>
                      )}
                    </td>
                    <td className="py-3 px-4 max-w-md">
                      <p className="text-slate-700 dark:text-slate-300 line-clamp-2" title={ticket.cleanQuestion}>
                        {ticket.cleanQuestion || '—'}
                      </p>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${getStatusBadgeClasses(
                          ticket.ticketCategory,
                          ticket.ticketStatus
                        )}`}
                      >
                        {ticket.ticketStatus}
                      </span>
                    </td>
                    <td className="py-3 px-4 max-w-xs">
                      {ticket.lastJiraComment ? (
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-800 dark:text-slate-200">
                            <MessageSquare className="w-3 h-3 text-blue-500 shrink-0" />
                            <span className="truncate">{ticket.lastJiraComment.author}</span>
                            {ticket.jiraComments.length > 1 && (
                              <span className="px-1.5 py-0.2 rounded bg-slate-100 dark:bg-slate-800 text-[10px] text-slate-500">
                                {ticket.jiraComments.length}
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-600 dark:text-slate-400 line-clamp-2" title={ticket.lastJiraComment.body}>
                            {ticket.lastJiraComment.body}
                          </p>
                        </div>
                      ) : (
                        <span className="text-[11px] text-slate-400 italic">No comments yet</span>
                      )}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap text-slate-500 dark:text-slate-400">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {ticket.createdAt ? new Date(ticket.createdAt).toLocaleString() : '—'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      {onSelectRow && (
                        <button
                          type="button"
                          onClick={() => onSelectRow(ticket)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-semibold transition cursor-pointer"
                        >
                          <Eye className="w-3 h-3" />
                          <span>Details</span>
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
