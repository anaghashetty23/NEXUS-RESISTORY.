/**
 * @fileoverview Page 1 — Overview Dashboard.
 * Aggregates live Raft cluster metrics, interactive 5-node topology,
 * Recharts telemetry visualizations, cluster health diagnostics, and recent events.
 */

import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight, Play, ShieldCheck, ShieldX } from 'lucide-react';
import { MiniTopology } from '../components/MiniTopology';
import { useCluster } from '../context/ClusterContext';
import { CLUSTER_NODE_IDS, DemoScenarioId, NodeId } from '../core/types';

const QUICK_SCENARIOS: ReadonlyArray<{ id: DemoScenarioId; label: string }> = [
  { id: 'DEMO_1_LEADER_FAILURE', label: 'Demo 1: Leader Failure' },
  { id: 'DEMO_2_NETWORK_PARTITION', label: 'Demo 2: 3v2 Partition' },
  { id: 'DEMO_3_MINORITY_WRITE_REJECTION', label: 'Demo 3: Split-Brain Block' },
  { id: 'DEMO_4_NODE_RECOVERY', label: 'Demo 4: Node Recovery' },
  { id: 'DEMO_5_MULTIPLE_NODE_FAILURE', label: 'Demo 5: Quorum Loss' },
  { id: 'DEMO_6_CONSISTENCY_VALIDATION', label: 'Demo 6: Consistency Proof' },
];

export function OverviewPage() {
  const {
    clusterState,
    metrics,
    setActivePage,
    setSelectedNodeId,
    runScenario,
    mutating,
  } = useCluster();

  if (!clusterState || !metrics) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          {Array.from({ length: 8 }).map((_, idx) => (
            <div
              key={idx}
              className="h-24 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
            />
          ))}
        </div>
      </div>
    );
  }

  const handleSelectNode = (nodeId: NodeId) => {
    setSelectedNodeId(nodeId);
    setActivePage('topology');
  };

  const nodeAvailabilityData = CLUSTER_NODE_IDS.map((id) => {
    const n = clusterState.nodes[id];
    const score =
      n.status === 'OFFLINE'
        ? 0
        : n.syncStatus === 'DISCONNECTED'
          ? 45
          : n.replicationLag > 0
            ? 75
            : 100;
    return {
      node: id,
      availability: score,
      status: n.status,
      role: n.role,
    };
  });

  const summaryCards = [
    {
      label: 'Total Nodes',
      value: String(metrics.totalNodes),
      sub: '5-node logical Raft quorum',
      tone: 'text-slate-900 dark:text-slate-100',
    },
    {
      label: 'Healthy Nodes',
      value: `${metrics.healthyNodes} / ${metrics.totalNodes}`,
      sub: `${metrics.recoveringNodes} recovering`,
      tone:
        metrics.healthyNodes >= 3
          ? 'text-emerald-600 dark:text-emerald-400'
          : 'text-red-600 dark:text-red-400',
    },
    {
      label: 'Failed Nodes',
      value: String(metrics.failedNodes),
      sub: metrics.failedNodes === 0 ? 'Zero offline nodes' : 'Requires restart & catch-up',
      tone:
        metrics.failedNodes === 0
          ? 'text-slate-900 dark:text-slate-100'
          : 'text-red-600 dark:text-red-400',
    },
    {
      label: 'Current Leader',
      value: metrics.currentLeader ?? 'NONE',
      sub: metrics.currentLeader ? 'Active AppendEntries heartbeats' : 'No leader elected',
      tone: metrics.currentLeader
        ? 'text-blue-600 dark:text-blue-400'
        : 'text-red-600 dark:text-red-400',
    },
    {
      label: 'Current Term',
      value: `Term ${metrics.currentTerm}`,
      sub: 'Monotonic Raft election term',
      tone: 'text-slate-900 dark:text-slate-100',
    },
    {
      label: 'Quorum Status',
      value: metrics.quorumAvailable ? 'QUORUM OK' : 'QUORUM LOST',
      sub: `${metrics.reachableFromLeader}/${metrics.totalNodes} reachable (needs ${metrics.quorumSize})`,
      tone: metrics.quorumAvailable
        ? 'text-emerald-600 dark:text-emerald-400'
        : 'text-red-600 dark:text-red-400',
    },
    {
      label: 'Committed Log Index',
      value: `#${metrics.committedLogIndex}`,
      sub: `${Object.keys(clusterState.configurations).length} active config keys`,
      tone: 'text-slate-900 dark:text-slate-100',
    },
    {
      label: 'Replication Health',
      value: `${metrics.replicationHealthPercent}%`,
      sub: metrics.partitionActive ? 'Partition active' : 'Full mesh synchronized',
      tone:
        metrics.replicationHealthPercent >= 80
          ? 'text-emerald-600 dark:text-emerald-400'
          : 'text-amber-600 dark:text-amber-400',
    },
  ];

  const handleQuickDemo = async (scenarioId: DemoScenarioId) => {
    await runScenario(scenarioId);
  };

  return (
    <div className="space-y-6">
      {/* Top 8 KPI Cards */}
      <section aria-label="Cluster summary metrics" className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {summaryCards.map((card) => (
          <div
            key={card.label}
            className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {card.label}
            </div>
            <div className={`mt-1.5 font-mono text-xl font-semibold tabular-nums ${card.tone}`}>
              {card.value}
            </div>
            <div className="mt-1 truncate text-xs text-slate-500 dark:text-slate-400">
              {card.sub}
            </div>
          </div>
        ))}
      </section>

      {/* Cluster Health Explanation + Quick Judge Scenarios */}
      <section className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 xl:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Live Cluster Topology
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Click any node to inspect its Raft state machine, log entries, or trigger actions.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActivePage('topology')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <span>Open React Flow Topology</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="mt-4">
            <MiniTopology state={clusterState} onSelectNode={handleSelectNode} />
          </div>
        </div>

        {/* System Status & Health Explanation */}
        <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div>
            <div className="flex items-center gap-2.5">
              {metrics.quorumAvailable ? (
                <ShieldCheck className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <ShieldX className="h-5 w-5 text-red-600 dark:text-red-400" />
              )}
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Current System Status
              </h2>
            </div>

            <div className="mt-3 rounded-lg bg-slate-100/80 p-3.5 text-xs leading-relaxed text-slate-700 dark:bg-slate-950/70 dark:text-slate-300">
              {metrics.quorumAvailable ? (
                <>
                  <div className="font-semibold text-emerald-600 dark:text-emerald-400">
                    {metrics.quorumStatusLabel}
                  </div>
                  <p className="mt-1.5">
                    Leader <span className="font-mono font-semibold">{metrics.currentLeader}</span>{' '}
                    coordinates linearizable writes in{' '}
                    <span className="font-mono font-semibold">Term {metrics.currentTerm}</span>.{' '}
                    {metrics.reachableFromLeader} of {metrics.totalNodes} nodes are reachable,
                    satisfying the Raft majority quorum of {metrics.quorumSize}.
                    {metrics.partitionActive &&
                      ' Minority partition nodes are isolated and strictly blocked from committing conflicting entries.'}
                  </p>
                </>
              ) : (
                <>
                  <div className="font-semibold text-red-600 dark:text-red-400">
                    QUORUM LOST — WRITES BLOCKED
                  </div>
                  <p className="mt-1.5">
                    Fewer than {metrics.quorumSize} connected healthy nodes are available (
                    {metrics.healthyNodes}/5 healthy). Consistent with the CAP theorem (CP),
                    NEXUS REGISTRY halts configuration mutations until majority quorum is restored
                    to prevent split-brain divergence.
                  </p>
                </>
              )}
            </div>
          </div>

          {/* One-Click Demo Launcher */}
          <div>
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                One-Click Judge Scenarios
              </h3>
              <button
                type="button"
                onClick={() => setActivePage('fault-lab')}
                className="text-xs text-blue-600 hover:underline dark:text-blue-400"
              >
                Full Lab
              </button>
            </div>
            <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-1">
              {QUICK_SCENARIOS.map((sc) => (
                <button
                  key={sc.id}
                  type="button"
                  disabled={mutating}
                  onClick={() => void handleQuickDemo(sc.id)}
                  className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-left text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-50 dark:border-slate-800 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <span className="truncate">{sc.label}</span>
                  <Play className="h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-blue-400" />
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Charts + Recent Events */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Replication Health Over Time */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Replication Health (%)
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Derived from node reachability and commit lag
          </p>
          <div className="mt-4 h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={clusterState.telemetryHistory}>
                <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.25} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#94a3b8' }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#94a3b8' }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#1e293b',
                    color: '#f1f5f9',
                    fontSize: '12px',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="replicationHealthPercent"
                  name="Health %"
                  stroke="#3b82f6"
                  fill="#3b82f6"
                  fillOpacity={0.18}
                  strokeWidth={2}
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Node Availability Chart */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Node Availability & Sync Score
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Live status across NODE-01 through NODE-05
          </p>
          <div className="mt-4 h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={nodeAvailabilityData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.25} />
                <XAxis dataKey="node" tick={{ fontSize: 11, fill: '#94a3b8' }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#94a3b8' }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#1e293b',
                    color: '#f1f5f9',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="availability" name="Availability" radius={[6, 6, 0, 0]} isAnimationActive={false}>
                  {nodeAvailabilityData.map((entry) => (
                    <Cell
                      key={entry.node}
                      fill={
                        entry.status === 'OFFLINE'
                          ? '#ef4444'
                          : entry.role === 'LEADER'
                            ? '#3b82f6'
                            : entry.availability < 100
                              ? '#f59e0b'
                              : '#10b981'
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Recent Cluster Events */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Recent Cluster Events
            </h2>
            <button
              type="button"
              onClick={() => setActivePage('timeline')}
              className="text-xs text-blue-600 hover:underline dark:text-blue-400"
            >
              View All
            </button>
          </div>

          <div className="mt-3 max-h-56 space-y-2.5 overflow-y-auto pr-1">
            {clusterState.events.slice(0, 8).map((evt) => (
              <div
                key={evt.id}
                className="border-b border-slate-100 pb-2 text-xs last:border-b-0 dark:border-slate-800/80"
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`font-mono text-[11px] font-semibold ${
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
                  <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                    {evt.timestamp.slice(11, 19)}
                  </span>
                </div>
                <p className="mt-0.5 text-slate-600 dark:text-slate-300">{evt.description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
