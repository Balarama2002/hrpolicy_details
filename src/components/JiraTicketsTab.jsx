import React, { useMemo, useState } from 'react';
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

function getStatusBadgeClasses(statusName) {
  const lower = String(statusName || '').toLowerCase();
  if (lower.includes('done') || lower.includes('resolved') || lower.includes('closed')) {
    return 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30';
  }
  if (lower.includes('progress') || lower.includes('review')) {
    return 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/30';
  }
  return 'bg-blue-500/10 text-blue-700 dark:text-blue-400 border-blue-500/30';
}

export default function JiraTicketsTab({ logs = [], isPersonalScope = false, onSelectRow, onRefreshLogs, isRefreshing = false }) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [creatorFilter, setCreatorFilter] = useState('all');

  const ticketRows = useMemo(() => {
    return (logs || [])
      .filter((item) => Boolean(item.jiraNumber))
      .map((item) => {
        const key = String(item.jiraNumber).trim().toUpperCase();
        const statusName = item.jiraStatus || 'Created / Open';
        const comments = Array.isArray(item.jiraComments) ? item.jiraComments : [];
        const lastComment = item.lastJiraComment || (comments.length > 0 ? comments[comments.length - 1] : null);
        return {
          ...item,
          jiraKey: key,
          createdBy: item.name || item.user_name || 'Unknown Employee',
          createdByEmail: item.user_email || item.email || '',
          ticketStatus: statusName,
          jiraComments: comments,
          lastJiraComment: lastComment,
        };
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [logs]);

  const uniqueStatuses = useMemo(() => {
    return Array.from(new Set(ticketRows.map((t) => t.ticketStatus))).sort();
  }, [ticketRows]);

  const uniqueCreators = useMemo(() => {
    return Array.from(new Set(ticketRows.map((t) => t.createdBy))).sort((a, b) => a.localeCompare(b));
  }, [ticketRows]);

  const filteredTickets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return ticketRows.filter((t) => {
      if (statusFilter !== 'all' && t.ticketStatus !== statusFilter) return false;
      if (creatorFilter !== 'all' && t.createdBy !== creatorFilter) return false;
      if (!q) return true;
      return (
        t.jiraKey.toLowerCase().includes(q) ||
        t.createdBy.toLowerCase().includes(q) ||
        t.createdByEmail.toLowerCase().includes(q) ||
        (t.jiraClosedUser || '').toLowerCase().includes(q) ||
        (t.cleanQuestion || '').toLowerCase().includes(q)
      );
    });
  }, [ticketRows, searchQuery, statusFilter, creatorFilter]);

  const summary = useMemo(() => {
    let resolvedCount = 0;
    let inProgressCount = 0;
    let openCount = 0;

    ticketRows.forEach((t) => {
      const s = t.ticketStatus.toLowerCase();
      if (s.includes('done') || s.includes('resolved') || s.includes('closed')) {
        resolvedCount += 1;
      } else if (s.includes('progress') || s.includes('review')) {
        inProgressCount += 1;
      } else {
        openCount += 1;
      }
    });

    return {
      total: ticketRows.length,
      openCount,
      inProgressCount,
      resolvedCount,
    };
  }, [ticketRows]);

  return (
    <div className="space-y-5 animate-fadeIn">
      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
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
            <span>Open</span>
            <AlertCircle className="w-4 h-4 text-blue-500" />
          </div>
          <div className="mt-2 text-2xl font-extrabold text-slate-900 dark:text-white">{summary.openCount}</div>
          <div className="mt-1 text-[11px] text-slate-500">Awaiting HR pickup</div>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
            <span>In Progress</span>
            <Clock className="w-4 h-4 text-indigo-500" />
          </div>
          <div className="mt-2 text-2xl font-extrabold text-slate-900 dark:text-white">{summary.inProgressCount}</div>
          <div className="mt-1 text-[11px] text-slate-500">Active HR follow-up items</div>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
            <span>Resolved / Done</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="mt-2 text-2xl font-extrabold text-slate-900 dark:text-white">{summary.resolvedCount}</div>
          <div className="mt-1 text-[11px] text-slate-500">Synced via n8n Data Table</div>
        </div>
      </div>

      {/* Main Tickets Table Card */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Ticket className="w-4 h-4 text-amber-500" />
              <span>{isPersonalScope ? 'My JIRA Tickets' : 'JIRA Escalation Tickets'}</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {isPersonalScope
                ? 'JIRA tickets created by you, their live status, and HR updates.'
                : 'All JIRA tickets created via the HR Agent, creator identity, and status/comments synced from n8n.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
            <div className="relative flex-1 sm:flex-initial">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search key, creator, question..."
                className="pl-8 pr-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/30 w-full sm:w-56"
              />
            </div>

            {(!isPersonalScope || uniqueCreators.length > 1) && (
              <div className="relative inline-flex items-center flex-1 sm:flex-initial min-w-[140px]">
                <User className="w-3.5 h-3.5 absolute left-2.5 text-slate-400 pointer-events-none" />
                <select
                  value={creatorFilter}
                  onChange={(e) => setCreatorFilter(e.target.value)}
                  aria-label="Filter by creator"
                  className="w-full sm:w-auto max-w-[200px] pl-8 pr-6 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/30 cursor-pointer truncate"
                >
                  <option value="all">All Creators ({uniqueCreators.length})</option>
                  {uniqueCreators.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
            )}

            <div className="relative inline-flex items-center flex-1 sm:flex-initial">
              <Filter className="w-3.5 h-3.5 absolute left-2.5 text-slate-400 pointer-events-none" />
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                aria-label="Filter by status"
                className="w-full sm:w-auto pl-8 pr-6 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/30 cursor-pointer"
              >
                <option value="all">All Statuses</option>
                {uniqueStatuses.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>

            {onRefreshLogs && (
              <button
                type="button"
                onClick={onRefreshLogs}
                disabled={isRefreshing}
                className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
                title="Refresh ticket statuses and comments from n8n"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
            )}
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
                          ticket.ticketStatus
                        )}`}
                      >
                        {ticket.ticketStatus}
                      </span>
                    </td>
                    <td className="py-3 px-4 max-w-xs">
                      {ticket.lastJiraComment || ticket.jiraClosedUser || ticket.jiraCommentAddedDate ? (
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-800 dark:text-slate-200">
                            <MessageSquare className="w-3 h-3 text-blue-500 shrink-0" />
                            <span className="truncate">{ticket.jiraClosedUser || ticket.lastJiraComment?.author || 'HR Team'}</span>
                            {ticket.jiraComments.length > 1 && (
                              <span className="px-1.5 py-0.2 rounded bg-slate-100 dark:bg-slate-800 text-[10px] text-slate-500">
                                {ticket.jiraComments.length}
                              </span>
                            )}
                          </div>
                          {ticket.lastJiraComment?.body && (
                            <p className="text-[11px] text-slate-600 dark:text-slate-400 line-clamp-2" title={ticket.lastJiraComment.body}>
                              {ticket.lastJiraComment.body}
                            </p>
                          )}
                          {(ticket.jiraCommentUpdatedDate || ticket.jiraCommentAddedDate || ticket.lastJiraComment?.created) && (
                            <div className="text-[10px] text-slate-400">
                              {new Date(ticket.jiraCommentUpdatedDate || ticket.jiraCommentAddedDate || ticket.lastJiraComment.created).toLocaleString()}
                            </div>
                          )}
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
