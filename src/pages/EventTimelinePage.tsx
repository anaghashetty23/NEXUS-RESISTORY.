/**
 * @fileoverview Page 8 — Chronological Event Timeline & Audit Logs.
 * Provides filtering by event type, severity, and search query, with clear confirmation.
 */

import { useMemo, useState } from 'react';
import { Search, Trash2 } from 'lucide-react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { useCluster } from '../context/ClusterContext';
import { EventSeverity } from '../core/types';

export function EventTimelinePage() {
  const { clusterState, clearAuditEvents, resetCluster, mutating } = useCluster();
  const [severityFilter, setSeverityFilter] = useState<'all' | EventSeverity>('all');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [query, setQuery] = useState('');
  const [confirmMode, setConfirmMode] = useState<'clear' | 'reset' | null>(null);

  const eventTypes = useMemo(() => {
    if (!clusterState) return ['all'];
    const unique = new Set(clusterState.events.map((e) => e.type));
    return ['all', ...Array.from(unique).sort()];
  }, [clusterState]);

  const filteredEvents = useMemo(() => {
    if (!clusterState) return [];
    return clusterState.events.filter((e) => {
      if (severityFilter !== 'all' && e.severity !== severityFilter) return false;
      if (typeFilter !== 'all' && e.type !== typeFilter) return false;
      if (
        query.trim() &&
        !e.description.toLowerCase().includes(query.toLowerCase()) &&
        !(e.nodeId ?? '').toLowerCase().includes(query.toLowerCase()) &&
        !e.type.toLowerCase().includes(query.toLowerCase())
      ) {
        return false;
      }
      return true;
    });
  }, [clusterState, severityFilter, typeFilter, query]);

  if (!clusterState) return null;

  const handleConfirm = async () => {
    const mode = confirmMode;
    setConfirmMode(null);
    if (mode === 'clear') {
      await clearAuditEvents();
    } else if (mode === 'reset') {
      await resetCluster();
    }
  };

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Audit Log & Consensus Timeline
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {filteredEvents.length} of {clusterState.events.length} chronological cluster events
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={mutating}
              onClick={() => setConfirmMode('clear')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Clear Events</span>
            </button>
            <button
              type="button"
              disabled={mutating}
              onClick={() => setConfirmMode('reset')}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Reset Demo
            </button>
          </div>
        </div>

        {/* Filters */}
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search node, event type, or description..."
              aria-label="Search audit events"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pr-3 pl-9 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            aria-label="Filter by event type"
            className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          >
            {eventTypes.map((t) => (
              <option key={t} value={t}>
                {t === 'all' ? 'All Event Types' : t}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
            {(['all', 'info', 'success', 'warning', 'error'] as const).map((sev) => (
              <button
                key={sev}
                type="button"
                onClick={() => setSeverityFilter(sev)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium capitalize transition-colors ${
                  severityFilter === sev
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                {sev}
              </button>
            ))}
          </div>
        </div>

        {/* Event List */}
        <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800/80">
          {filteredEvents.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
              No events match the selected filters.
            </div>
          ) : (
            filteredEvents.map((evt) => (
              <div
                key={evt.id}
                className="flex flex-col justify-between gap-2 py-3 text-xs sm:flex-row sm:items-center"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                    <span
                      className={`font-semibold ${
                        evt.severity === 'error'
                          ? 'text-red-600 dark:text-red-400'
                          : evt.severity === 'warning'
                            ? 'text-amber-600 dark:text-amber-400'
                            : evt.severity === 'success'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-blue-600 dark:text-blue-400'
                      }`}
                    >
                      {evt.type}
                    </span>
                    {evt.nodeId && (
                      <>
                        <span className="text-slate-400">·</span>
                        <span className="font-semibold text-slate-700 dark:text-slate-200">
                          {evt.nodeId}
                        </span>
                      </>
                    )}
                    {evt.term !== null && (
                      <>
                        <span className="text-slate-400">·</span>
                        <span className="text-slate-500 dark:text-slate-400">Term {evt.term}</span>
                      </>
                    )}
                    {evt.logIndex !== null && (
                      <>
                        <span className="text-slate-400">·</span>
                        <span className="text-slate-500 dark:text-slate-400">
                          Index #{evt.logIndex}
                        </span>
                      </>
                    )}
                  </div>
                  <p className="mt-1 text-slate-700 dark:text-slate-300">{evt.description}</p>
                </div>

                <div className="shrink-0 font-mono text-[11px] text-slate-400 tabular-nums">
                  {evt.timestamp.replace('T', ' ').slice(0, 19)}
                </div>
              </div>
            ))
          )}
        </div>
      </section>

      <ConfirmDialog
        open={Boolean(confirmMode)}
        title={confirmMode === 'clear' ? 'Clear Audit Timeline?' : 'Reset Demo Cluster?'}
        description={
          confirmMode === 'clear'
            ? 'This removes historical audit log entries from the timeline view while preserving active cluster state and configurations.'
            : 'This resets all nodes, terms, partitions, configurations, and events back to the clean initial 5-node demonstration state.'
        }
        confirmLabel={confirmMode === 'clear' ? 'Clear Events' : 'Reset Demo'}
        variant="warning"
        onConfirm={() => void handleConfirm()}
        onCancel={() => setConfirmMode(null)}
      />
    </div>
  );
}
