import React, { useMemo, useState } from 'react';
import {
  Ticket, ExternalLink, Search, RefreshCw, Loader2,
  CheckCircle2, Clock, AlertCircle, MessageSquare, Eye, Flame, Users
} from 'lucide-react';
import { getBackendBaseUrl } from '../../services/hostingerAuthService';

function getStatusBadgeStyle(statusRaw = '') {
  const s = String(statusRaw || 'Open').trim().toLowerCase();
  if (s.includes('done') || s.includes('resolved') || s.includes('closed') || s.includes('complete')) {
    return 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25';
  }
  if (s.includes('progress') || s.includes('review') || s.includes('working')) {
    return 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/25';
  }
  return 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/25';
}

const SLA_HOURS = 24;

function getTicketSlaInfo(t) {
  const s = String(t.jiraStatus || 'Open').trim().toLowerCase();
  const isDone = s.includes('done') || s.includes('resolved') || s.includes('closed') || s.includes('complete');
  const createdMs = new Date(t.createdAt).getTime();
  if (Number.isNaN(createdMs)) {
    return { ageHours: 0, ageLabel: '—', slaState: isDone ? 'done' : 'ok', isDone };
  }
  const endMs = isDone && t.jiraCommentUpdatedDate
    ? Math.max(createdMs, new Date(t.jiraCommentUpdatedDate).getTime() || Date.now())
    : Date.now();
  const ageHours = Math.max(0, (endMs - createdMs) / 3600000);
  const days = Math.floor(ageHours / 24);
  const remH = Math.floor(ageHours % 24);
  const ageLabel = days > 0 ? `${days}d ${remH}h` : `${Math.max(1, Math.round(ageHours))}h`;

  if (isDone) return { ageHours, ageLabel, slaState: 'done', isDone: true };
  if (ageHours >= SLA_HOURS) return { ageHours, ageLabel, slaState: 'breached', isDone: false };
  if (ageHours >= 12) return { ageHours, ageLabel, slaState: 'at_risk', isDone: false };
  return { ageHours, ageLabel, slaState: 'ok', isDone: false };
}
function formatDate(val) {
  if (!val) return '—';
  const d = new Date(val);
  if (isNaN(d.getTime())) return String(val);
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function JiraTicketsPage({ logs = [], onRefresh, onSelectTicket, isRefreshing = false }) {
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [isSyncingJira, setIsSyncingJira] = useState(false);
  const [syncMessage, setSyncMessage] = useState('');
  const [syncError, setSyncError] = useState('');

  const ticketRows = useMemo(() => {
    return (logs || [])
      .filter((row) => Boolean(row.jiraNumber && String(row.jiraNumber).trim() !== ''))
      .map((row) => ({ ...row, sla: getTicketSlaInfo(row) }))
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  }, [logs]);

  const counts = useMemo(() => {
    let openCount = 0;
    let inProgressCount = 0;
    let doneCount = 0;
    let slaBreachedCount = 0;
    ticketRows.forEach((t) => {
      const s = String(t.jiraStatus || 'Open').toLowerCase();
      if (s.includes('done') || s.includes('resolved') || s.includes('closed') || s.includes('complete')) {
        doneCount++;
      } else if (s.includes('progress') || s.includes('review') || s.includes('working')) {
        inProgressCount++;
      } else {
        openCount++;
      }
      if (t.sla?.slaState === 'breached') {
        slaBreachedCount++;
      }
    });
    return { total: ticketRows.length, openCount, inProgressCount, doneCount, slaBreachedCount };
  }, [ticketRows]);

  const filteredTickets = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return ticketRows.filter((t) => {
      const s = String(t.jiraStatus || 'Open').toLowerCase();
      if (statusFilter === 'open' && (s.includes('done') || s.includes('resolved') || s.includes('closed') || s.includes('progress'))) {
        return false;
      }
      if (statusFilter === 'in_progress' && !(s.includes('progress') || s.includes('review') || s.includes('working'))) {
        return false;
      }
      if (statusFilter === 'done' && !(s.includes('done') || s.includes('resolved') || s.includes('closed') || s.includes('complete'))) {
        return false;
      }
      if (statusFilter === 'sla_breached' && t.sla?.slaState !== 'breached') {
        return false;
      }
      if (!q) return true;
      return (
        String(t.jiraNumber || '').toLowerCase().includes(q) ||
        String(t.name || '').toLowerCase().includes(q) ||
        String(t.email || '').toLowerCase().includes(q) ||
        String(t.cleanQuestion || '').toLowerCase().includes(q) ||
        String(t.jiraStatus || '').toLowerCase().includes(q) ||
        String(t.jiraComments || '').toLowerCase().includes(q) ||
        String(t.jiraClosedUser || '').toLowerCase().includes(q)
      );
    });
  }, [ticketRows, searchTerm, statusFilter]);

  const handleSyncJiraStatuses = async () => {
    setIsSyncingJira(true);
    setSyncMessage('');
    setSyncError('');
    try {
      const base = getBackendBaseUrl();
      const sep = base.includes('?') ? '&' : '?';
      const res = await fetch(`${base}${sep}action=n8n-jira-sync`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ trigger: 'ui_manual_sync', timestamp: new Date().toISOString() }),
      });
      if (!res.ok) {
        const txt = await res.text().catch(() => '');
        throw new Error(txt || `Sync webhook returned HTTP ${res.status}`);
      }
      if (typeof onRefresh === 'function') {
        await onRefresh();
      }
      setSyncMessage('✓ Synced latest JIRA ticket statuses & comments from n8n Data Table.');
    } catch (err) {
      setSyncError(err.message || 'Could not reach JIRA status sync workflow in n8n.');
    } finally {
      setIsSyncingJira(false);
    }
  };

  return (
    <div className="space-y-5 animate-fadeIn">
      {/* Header */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 sm:p-6 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/25 flex items-center justify-center shrink-0">
            <Ticket className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
              HR &amp; IT JIRA Escalation Tickets
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Track all JIRA tickets raised by employees, live ticket status, latest HR comments, and who updated/closed each ticket
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            disabled={isSyncingJira || isRefreshing}
            onClick={handleSyncJiraStatuses}
            className="px-4 py-2 rounded-xl text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 shadow-sm flex items-center gap-2 transition-all cursor-pointer"
          >
            {isSyncingJira || isRefreshing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            <span>{isSyncingJira ? 'Syncing JIRA…' : 'Sync JIRA Status'}</span>
          </button>
        </div>
      </div>

      {syncMessage && (
        <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-700 dark:text-emerald-300 font-medium flex items-center justify-between">
          <span>{syncMessage}</span>
          <button type="button" onClick={() => setSyncMessage('')} className="text-emerald-600 hover:underline cursor-pointer">Dismiss</button>
        </div>
      )}

      {syncError && (
        <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/25 text-xs text-rose-700 dark:text-rose-300 font-medium flex items-center justify-between">
          <span>{syncError}</span>
          <button type="button" onClick={() => setSyncError('')} className="text-rose-600 hover:underline cursor-pointer">Dismiss</button>
        </div>
      )}

      {counts.slaBreachedCount > 0 && (
        <div className="p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/25 text-xs text-rose-700 dark:text-rose-300 font-medium flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Flame className="w-4 h-4 text-rose-500 shrink-0" />
            <span>
              <strong>SLA Breach Alert:</strong> {counts.slaBreachedCount} open ticket{counts.slaBreachedCount > 1 ? 's have' : ' has'} exceeded the 24-hour response SLA.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setStatusFilter('sla_breached')}
            className="px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-bold shrink-0 cursor-pointer"
          >
            View Overdue Tickets
          </button>
        </div>
      )}

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Total Tickets</div>
          <div className="text-2xl font-extrabold text-slate-900 dark:text-white mt-1">{counts.total}</div>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm">
          <div className="text-[11px] font-bold uppercase tracking-wider text-blue-500 flex items-center gap-1">
            <AlertCircle className="w-3.5 h-3.5" /> Open / To Do
          </div>
          <div className="text-2xl font-extrabold text-slate-900 dark:text-white mt-1">{counts.openCount}</div>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm">
          <div className="text-[11px] font-bold uppercase tracking-wider text-amber-500 flex items-center gap-1">
            <Clock className="w-3.5 h-3.5" /> In Progress
          </div>
          <div className="text-2xl font-extrabold text-slate-900 dark:text-white mt-1">{counts.inProgressCount}</div>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm">
          <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-500 flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5" /> Resolved / Done
          </div>
          <div className="text-2xl font-extrabold text-slate-900 dark:text-white mt-1">{counts.doneCount}</div>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-rose-200/80 dark:border-rose-900/50 shadow-sm">
          <div className="text-[11px] font-bold uppercase tracking-wider text-rose-500 flex items-center gap-1">
            <Flame className="w-3.5 h-3.5" /> SLA Breached (&gt;24h)
          </div>
          <div className="text-2xl font-extrabold text-rose-600 dark:text-rose-400 mt-1">{counts.slaBreachedCount}</div>
        </div>
      </div>

      {/* Filters + Tickets Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200/80 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 flex-wrap">
            {[
              { id: 'all', label: `All (${counts.total})` },
              { id: 'open', label: `Open (${counts.openCount})` },
              { id: 'in_progress', label: `In Progress (${counts.inProgressCount})` },
              { id: 'done', label: `Done (${counts.doneCount})` },
              { id: 'sla_breached', label: `SLA Breached (${counts.slaBreachedCount})` },
            ].map((pill) => (
              <button
                key={pill.id}
                type="button"
                onClick={() => setStatusFilter(pill.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                  statusFilter === pill.id
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 shadow-xs'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {pill.label}
              </button>
            ))}
          </div>

          <div className="relative sm:w-72">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search key, employee, comment..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-950/80 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 uppercase tracking-wider text-[10px]">
                <th className="py-3 px-4 font-bold">Ticket Key</th>
                <th className="py-3 px-4 font-bold">Created By</th>
                <th className="py-3 px-4 font-bold">Employee Query</th>
                <th className="py-3 px-4 font-bold">Status</th>
                <th className="py-3 px-4 font-bold">Latest HR / JIRA Comment</th>
                <th className="py-3 px-4 font-bold">Age &amp; SLA</th>
                <th className="py-3 px-4 font-bold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
              {filteredTickets.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400">
                    No JIRA tickets found matching the current filters.
                  </td>
                </tr>
              ) : (
                filteredTickets.map((t) => {
                  const latestComment = t.latestJiraComment || '';
                  const totalComments = Array.isArray(t.jiraCommentsList) ? t.jiraCommentsList.length : 0;
                  const watcherCount = Array.isArray(t.watchers) ? t.watchers.length : 0;
                  return (
                  <tr
                    key={`${t.id}_${t.jiraNumber}`}
                    onClick={() => onSelectTicket && onSelectTicket(t)}
                    className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors align-middle cursor-pointer"
                  >
                    <td className="py-3.5 px-4 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                      <div className="flex items-center gap-1.5">
                        {t.jiraUrl ? (
                          <a
                            href={t.jiraUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/20 font-mono font-bold hover:bg-amber-500/20 transition-colors"
                          >
                            <Ticket className="w-3 h-3" />
                            <span>{t.jiraNumber}</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        ) : (
                          <span className="font-mono font-bold text-slate-800 dark:text-slate-200">{t.jiraNumber}</span>
                        )}
                        {watcherCount > 0 && (
                          <span
                            title={`${watcherCount} duplicate watcher(s) linked`}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-500/10 text-indigo-600 dark:text-indigo-300 border border-indigo-500/20"
                          >
                            <Users className="w-3 h-3" />+{watcherCount}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-semibold text-slate-900 dark:text-white">{t.name || 'Employee'}</div>
                      {t.email && <div className="text-[11px] text-slate-400">{t.email}</div>}
                    </td>
                    <td className="py-3.5 px-4 max-w-sm">
                      <p className="text-slate-700 dark:text-slate-300 line-clamp-2" title={t.cleanQuestion}>
                        {t.cleanQuestion || '—'}
                      </p>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold border ${getStatusBadgeStyle(t.jiraStatus)}`}>
                        {t.jiraStatus || 'Open'}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 max-w-xs">
                      {latestComment ? (
                        <div className="flex items-start gap-1.5 text-slate-700 dark:text-slate-300">
                          <MessageSquare className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                          <div className="min-w-0">
                            <p className="line-clamp-1 font-medium" title={latestComment}>{latestComment}</p>
                            {totalComments > 1 && (
                              <span className="text-[10px] text-indigo-600 dark:text-indigo-400 font-semibold">
                                +{totalComments - 1} earlier comment{totalComments - 1 > 1 ? 's' : ''}
                              </span>
                            )}
                          </div>
                        </div>
                      ) : (
                        <span className="text-slate-400 italic">No comments yet</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap text-[11px]">
                      <div className="flex flex-col gap-1">
                        <div className="inline-flex items-center gap-1.5">
                          <span className="font-semibold text-slate-700 dark:text-slate-200">
                            {t.sla?.ageLabel || '—'}
                          </span>
                          {t.sla?.slaState === 'breached' && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/25">
                              SLA Breached
                            </span>
                          )}
                          {t.sla?.slaState === 'at_risk' && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/25">
                              At Risk
                            </span>
                          )}
                          {t.sla?.slaState === 'ok' && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                              On Track
                            </span>
                          )}
                        </div>
                        <span className="text-[10px] text-slate-400">{formatDate(t.createdAt)}</span>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() => onSelectTicket && onSelectTicket(t)}
                        className="px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 border border-slate-200/80 dark:border-slate-700 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Details</span>
                      </button>
                    </td>
                  </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
