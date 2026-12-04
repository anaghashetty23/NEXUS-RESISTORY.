/**
 * @fileoverview Page 4 & 7 — Replication Monitor & Node Recovery.
 * Displays live per-node log index, commit index, last applied index, replication lag,
 * Recharts commit comparison chart, replication events, and deterministic Node Recovery
 * catch-up synchronization status.
 */

import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { RefreshCw } from 'lucide-react';
import { useCluster } from '../context/ClusterContext';
import { CLUSTER_NODE_IDS } from '../core/types';

export function ReplicationMonitorPage() {
  const { clusterState, metrics, restartNodeById, mutating } = useCluster();

  if (!clusterState || !metrics) return null;

  const nodes = CLUSTER_NODE_IDS.map((id) => clusterState.nodes[id]);
  const targetIndex = Math.max(1, metrics.committedLogIndex);

  const chartData = nodes.map((n) => ({
    node: n.id,
    commitIndex: n.commitIndex,
    lastApplied: n.lastApplied,
    lag: n.replicationLag,
  }));

  const replicationEvents = clusterState.events
    .filter((e) =>
      [
        'LOG_REPLICATED',
        'ENTRY_COMMITTED',
        'NODE_RECOVERED',
        'SYNCHRONIZATION_COMPLETED',
        'NODE_STOPPED',
      ].includes(e.type)
    )
    .slice(0, 10);

  const recoveryList = Object.values(clusterState.recoveryRecords);

  return (
    <div className="space-y-6">
      {/* Replication Status Table */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Raft Log Replication Matrix
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Authoritative cluster commit index:{' '}
              <span className="font-mono font-semibold tabular-nums">
                #{metrics.committedLogIndex}
              </span>{' '}
              · Term{' '}
              <span className="font-mono font-semibold tabular-nums">{metrics.currentTerm}</span>
            </p>
          </div>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <th className="py-2.5 pr-3 font-medium">Node ID</th>
                <th className="py-2.5 pr-3 font-medium">Role</th>
                <th className="py-2.5 pr-3 text-right font-medium">Last Log</th>
                <th className="py-2.5 pr-3 text-right font-medium">Commit Index</th>
                <th className="py-2.5 pr-3 text-right font-medium">Last Applied</th>
                <th className="py-2.5 pr-3 text-right font-medium">Lag</th>
                <th className="py-2.5 pr-3 font-medium">Sync Progress</th>
                <th className="py-2.5 pr-3 font-medium">Connection</th>
                <th className="py-2.5 text-right font-medium">Last Sync</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {nodes.map((node) => {
                const lastLogIndex = node.log[node.log.length - 1]?.index ?? 0;
                const progressPct = Math.min(
                  100,
                  Math.round((node.commitIndex / targetIndex) * 100)
                );

                return (
                  <tr key={node.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                    <td className="py-3 pr-3 font-mono font-semibold text-slate-900 dark:text-slate-100">
                      {node.id}
                    </td>
                    <td className="py-3 pr-3 font-mono font-medium">
                      <span
                        className={
                          node.role === 'LEADER'
                            ? 'text-blue-600 dark:text-blue-400'
                            : 'text-slate-600 dark:text-slate-300'
                        }
                      >
                        {node.role}
                      </span>
                    </td>
                    <td className="py-3 pr-3 text-right font-mono tabular-nums">
                      #{lastLogIndex}
                    </td>
                    <td className="py-3 pr-3 text-right font-mono tabular-nums">
                      #{node.commitIndex}
                    </td>
                    <td className="py-3 pr-3 text-right font-mono tabular-nums">
                      #{node.lastApplied}
                    </td>
                    <td
                      className={`py-3 pr-3 text-right font-mono font-semibold tabular-nums ${
                        node.replicationLag > 0
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      {node.replicationLag}
                    </td>
                    <td className="py-3 pr-3">
                      <div className="flex items-center gap-2">
                        <div className="h-2 w-24 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                          <div
                            className={`h-full transition-all ${
                              node.status === 'OFFLINE'
                                ? 'bg-red-500'
                                : progressPct === 100
                                  ? 'bg-emerald-500'
                                  : 'bg-amber-500'
                            }`}
                            style={{ width: `${progressPct}%` }}
                          />
                        </div>
                        <span className="font-mono text-[11px] tabular-nums">{progressPct}%</span>
                      </div>
                    </td>
                    <td className="py-3 pr-3">
                      <span
                        className={`font-mono text-[11px] font-semibold ${
                          node.status === 'OFFLINE'
                            ? 'text-red-600 dark:text-red-400'
                            : node.syncStatus === 'IN_SYNC'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {node.status === 'OFFLINE' ? 'OFFLINE' : node.syncStatus}
                      </span>
                    </td>
                    <td className="py-3 text-right font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      {node.lastSyncTime.slice(11, 19)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Charts & Node Recovery Section */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Commit Index vs Last Applied per Node
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Verifies state machine consistency across reachable followers
          </p>
          <div className="mt-4 h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.25} />
                <XAxis dataKey="node" tick={{ fontSize: 11, fill: '#94a3b8' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#94a3b8' }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#1e293b',
                    color: '#f1f5f9',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="commitIndex" name="Commit Index" fill="#3b82f6" radius={[4, 4, 0, 0]} isAnimationActive={false} />
                <Bar dataKey="lastApplied" name="Last Applied" fill="#10b981" radius={[4, 4, 0, 0]} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Dedicated Node Recovery & Catch-up Tracker */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Node Recovery & Log Catch-Up
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Tracks missing committed entries and deterministic synchronization progress
              </p>
            </div>
          </div>

          <div className="mt-4 space-y-3">
            {nodes.some((n) => n.status === 'OFFLINE' || n.replicationLag > 0) && (
              <div className="space-y-2">
                {nodes
                  .filter((n) => n.status === 'OFFLINE' || n.replicationLag > 0)
                  .map((n) => {
                    const missing = Math.max(0, metrics.committedLogIndex - n.commitIndex);
                    return (
                      <div
                        key={n.id}
                        className="flex items-center justify-between gap-3 rounded-lg border border-amber-300/70 bg-amber-50 p-3 text-xs dark:border-amber-900/60 dark:bg-amber-950/30"
                      >
                        <div>
                          <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                            {n.id} ({n.status})
                          </div>
                          <div className="mt-0.5 text-slate-600 dark:text-slate-300">
                            Last index #{n.commitIndex} · Missing {missing} committed entr
                            {missing === 1 ? 'y' : 'ies'} (target #{metrics.committedLogIndex})
                          </div>
                        </div>
                        {n.status === 'OFFLINE' && (
                          <button
                            type="button"
                            disabled={mutating}
                            onClick={() => void restartNodeById(n.id)}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50 whitespace-nowrap shrink-0"
                          >
                            <RefreshCw className="h-3.5 w-3.5" />
                            <span>Recover</span>
                          </button>
                        )}
                      </div>
                    );
                  })}
              </div>
            )}

            {recoveryList.length > 0 ? (
              <div className="space-y-2">
                {recoveryList.map((rec) => (
                  <div
                    key={rec.nodeId}
                    className="rounded-lg border border-slate-200 p-3 text-xs dark:border-slate-800"
                  >
                    <div className="flex items-center justify-between font-mono">
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        {rec.nodeId} · {rec.status}
                      </span>
                      <span className="text-emerald-600 dark:text-emerald-400">
                        {rec.syncedEntries}/{rec.missingEntries} synced ({rec.progressPercent}%)
                      </span>
                    </div>
                    <div className="mt-1 text-slate-600 dark:text-slate-300">
                      Leader {rec.leaderId ?? 'None'} · Synchronized from #{rec.lastKnownIndex} to
                      #{rec.targetCommitIndex}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              !nodes.some((n) => n.status === 'OFFLINE' || n.replicationLag > 0) && (
                <div className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
                  All 5 nodes are synchronized at index #{metrics.committedLogIndex}. Crash and
                  restart a node after committing writes to observe log catch-up here.
                </div>
              )
            )}
          </div>
        </div>
      </section>

      {/* Recent Replication Events */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Recent Replication & Recovery Events
        </h2>
        <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800/70">
          {replicationEvents.map((evt) => (
            <div key={evt.id} className="flex items-center justify-between gap-4 py-2.5 text-xs">
              <div className="min-w-0">
                <span className="font-mono font-semibold text-blue-600 dark:text-blue-400">
                  {evt.type}
                </span>
                <span className="mx-2 text-slate-400">·</span>
                <span className="text-slate-700 dark:text-slate-300">{evt.description}</span>
              </div>
              <span className="shrink-0 font-mono text-[11px] text-slate-400 tabular-nums">
                {evt.timestamp.slice(11, 19)}
              </span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
