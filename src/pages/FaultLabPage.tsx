/**
 * @fileoverview Page 5 — Fault Injection Lab & Judge Demo Scenarios Playground.
 * Executes real Raft leader crashes, follower failures, multi-node quorum loss,
 * node restarts, elections, and the 6 deterministic end-to-end demo scenarios.
 */

import { useState } from 'react';
import {
  Play,
  Power,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Vote,
  Zap,
} from 'lucide-react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { useCluster } from '../context/ClusterContext';
import {
  CLUSTER_NODE_IDS,
  DemoScenarioId,
  DemoScenarioResult,
  NodeId,
} from '../core/types';

const DEMO_SCENARIOS: ReadonlyArray<{
  id: DemoScenarioId;
  title: string;
  description: string;
}> = [
  {
    id: 'DEMO_1_LEADER_FAILURE',
    title: 'Demo 1 — Leader Failure',
    description: 'Crashes the current leader and demonstrates automatic election + failover write.',
  },
  {
    id: 'DEMO_2_NETWORK_PARTITION',
    title: 'Demo 2 — Network Partition',
    description: 'Creates a 3-vs-2 partition and demonstrates majority quorum continuity.',
  },
  {
    id: 'DEMO_3_MINORITY_WRITE_REJECTION',
    title: 'Demo 3 — Minority Write Rejection',
    description: 'Attempts a configuration update from a 2-node minority partition and blocks it.',
  },
  {
    id: 'DEMO_4_NODE_RECOVERY',
    title: 'Demo 4 — Node Recovery',
    description: 'Restarts a crashed follower after writes and synchronizes missing committed entries.',
  },
  {
    id: 'DEMO_5_MULTIPLE_NODE_FAILURE',
    title: 'Demo 5 — Multiple Node Failure',
    description: 'Crashes 3 of 5 nodes to lose quorum and proves writes are safely blocked.',
  },
  {
    id: 'DEMO_6_CONSISTENCY_VALIDATION',
    title: 'Demo 6 — Consistency Validation',
    description: 'Proves conflicting writes cannot commit during a split and all nodes converge.',
  },
];

type PendingConfirm =
  | { type: 'crash-leader'; nodeId: NodeId }
  | { type: 'crash-follower'; nodeId: NodeId }
  | { type: 'crash-multi'; nodeIds: NodeId[] }
  | { type: 'reset-cluster' }
  | null;

export function FaultLabPage() {
  const {
    clusterState,
    metrics,
    crashNodes,
    restartNodeById,
    restoreAll,
    runElection,
    resetCluster,
    runScenario,
    mutating,
  } = useCluster();

  const [targetNode, setTargetNode] = useState<NodeId>('NODE-02');
  const [multiTargets, setMultiTargets] = useState<NodeId[]>(['NODE-03', 'NODE-04', 'NODE-05']);
  const [confirmAction, setConfirmAction] = useState<PendingConfirm>(null);
  const [activeScenarioResult, setActiveScenarioResult] = useState<Omit<
    DemoScenarioResult,
    'state'
  > | null>(null);

  if (!clusterState || !metrics) return null;

  const leaderId = metrics.currentLeader;
  const followers = CLUSTER_NODE_IDS.filter(
    (id) => id !== leaderId && clusterState.nodes[id].status !== 'OFFLINE'
  );

  const toggleMultiTarget = (id: NodeId) => {
    setMultiTargets((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleConfirm = async () => {
    if (!confirmAction) return;
    const action = confirmAction;
    setConfirmAction(null);
    if (action.type === 'crash-leader') {
      await crashNodes([action.nodeId]);
    } else if (action.type === 'crash-follower') {
      await crashNodes([action.nodeId]);
    } else if (action.type === 'crash-multi') {
      await crashNodes(action.nodeIds);
    } else if (action.type === 'reset-cluster') {
      setActiveScenarioResult(null);
      await resetCluster();
    }
  };

  const handleRunScenario = async (id: DemoScenarioId) => {
    const res = await runScenario(id);
    if (res) {
      setActiveScenarioResult(res);
    }
  };

  return (
    <div className="space-y-6">
      {/* Fault Injection Controls */}
      <section className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 xl:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Fault Injection Control Panel
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Inject real leader crashes, follower failures, and elections into the Raft engine.
              </p>
            </div>
            <div className="font-mono text-xs text-slate-600 dark:text-slate-300 tabular-nums">
              Leader: {leaderId ?? 'NONE'} · Healthy: {metrics.healthyNodes}/5 · Term{' '}
              {metrics.currentTerm}
            </div>
          </div>

          {/* Target Node Selector */}
          <div className="mt-4">
            <label
              htmlFor="fault-target-node"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Target Node
            </label>
            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-5">
              {CLUSTER_NODE_IDS.map((id) => {
                const node = clusterState.nodes[id];
                const isSelected = targetNode === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setTargetNode(id)}
                    className={`rounded-lg border px-3 py-2 text-left text-xs transition-colors ${
                      isSelected
                        ? 'border-blue-500 bg-blue-500/10 text-blue-600 dark:text-blue-400'
                        : 'border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <div className="font-mono font-semibold">{id}</div>
                    <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      {node.role} · {node.status}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Primary Fault Buttons */}
          <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <button
              type="button"
              disabled={mutating || !leaderId}
              onClick={() => leaderId && setConfirmAction({ type: 'crash-leader', nodeId: leaderId })}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-red-600 px-4 py-2.5 text-xs font-medium text-white hover:bg-red-700 disabled:opacity-50"
            >
              <Power className="h-4 w-4" />
              <span>Crash Current Leader ({leaderId ?? 'None'})</span>
            </button>

            <button
              type="button"
              disabled={
                mutating ||
                clusterState.nodes[targetNode].status === 'OFFLINE' ||
                clusterState.nodes[targetNode].role === 'LEADER'
              }
              onClick={() =>
                setConfirmAction({
                  type: 'crash-follower',
                  nodeId: targetNode,
                })
              }
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-red-300 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-700 hover:bg-red-100 disabled:opacity-50 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300 dark:hover:bg-red-950/70"
            >
              <ShieldAlert className="h-4 w-4" />
              <span>
                Crash Selected Follower (
                {clusterState.nodes[targetNode].role === 'LEADER'
                  ? followers[0] ?? 'Select Follower'
                  : targetNode}
                )
              </span>
            </button>

            <button
              type="button"
              disabled={mutating || clusterState.nodes[targetNode].status === 'HEALTHY'}
              onClick={() => void restartNodeById(targetNode)}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              <RefreshCw className="h-4 w-4" />
              <span>Restart Node ({targetNode})</span>
            </button>

            <button
              type="button"
              disabled={mutating}
              onClick={() => void runElection(targetNode)}
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 px-4 py-2.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Vote className="h-4 w-4" />
              <span>Trigger Election</span>
            </button>

            <button
              type="button"
              disabled={mutating || metrics.failedNodes === 0}
              onClick={() => void restoreAll()}
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-700 hover:bg-emerald-100 disabled:opacity-50 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300"
            >
              <Zap className="h-4 w-4" />
              <span>Restore All Nodes</span>
            </button>

            <button
              type="button"
              disabled={mutating}
              onClick={() => setConfirmAction({ type: 'reset-cluster' })}
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 px-4 py-2.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <RotateCcw className="h-4 w-4" />
              <span>Reset Cluster</span>
            </button>
          </div>

          {/* Multi-Node Crash Selector */}
          <div className="mt-5 rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/60">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Crash Multiple Nodes Simultaneously
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  Select 2 or 3 nodes to simulate cascading failures and quorum loss.
                </div>
              </div>
              <button
                type="button"
                disabled={mutating || multiTargets.length === 0}
                onClick={() =>
                  setConfirmAction({ type: 'crash-multi', nodeIds: multiTargets })
                }
                className="rounded-lg bg-red-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-red-700 disabled:opacity-50 whitespace-nowrap"
              >
                Crash Selected ({multiTargets.length})
              </button>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {CLUSTER_NODE_IDS.map((id) => {
                const checked = multiTargets.includes(id);
                return (
                  <label
                    key={id}
                    className={`inline-flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-mono ${
                      checked
                        ? 'border-red-500/70 bg-red-500/10 text-red-600 dark:text-red-400'
                        : 'border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleMultiTarget(id)}
                      className="accent-red-600"
                    />
                    <span>{id}</span>
                  </label>
                );
              })}
            </div>
          </div>
        </div>

        {/* Live Action & Consensus Event Feed */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Live Consensus Feed
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Real-time Raft election votes, heartbeats, crashes, and recoveries
          </p>
          <div className="mt-3 max-h-[360px] space-y-2.5 overflow-y-auto pr-1">
            {clusterState.events.slice(0, 12).map((evt) => (
              <div
                key={evt.id}
                className="rounded-lg border border-slate-200 p-2.5 text-xs dark:border-slate-800"
              >
                <div className="flex items-center justify-between font-mono text-[11px]">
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
                  <span className="text-slate-400 tabular-nums">
                    T{evt.term ?? '-'} · {evt.timestamp.slice(11, 19)}
                  </span>
                </div>
                <p className="mt-1 text-slate-600 dark:text-slate-300">{evt.description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 6 One-Click Judge Demo Scenarios Playground */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Hackathon Demonstration Scenarios
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              One-click demonstrations executing authentic backend Raft state transitions with full
              step-by-step audit traces.
            </p>
          </div>
          {activeScenarioResult && (
            <button
              type="button"
              disabled={mutating}
              onClick={() => setConfirmAction({ type: 'reset-cluster' })}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Reset After Demo
            </button>
          )}
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {DEMO_SCENARIOS.map((sc) => (
            <div
              key={sc.id}
              className="flex flex-col justify-between rounded-xl border border-slate-200 p-4 dark:border-slate-800"
            >
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {sc.title}
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  {sc.description}
                </p>
              </div>
              <button
                type="button"
                disabled={mutating}
                onClick={() => void handleRunScenario(sc.id)}
                className="mt-4 inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
              >
                <Play className="h-3.5 w-3.5" />
                <span>Execute Scenario</span>
              </button>
            </div>
          ))}
        </div>

        {/* Scenario Execution Trace */}
        {activeScenarioResult && (
          <div className="mt-6 rounded-xl border border-blue-500/40 bg-blue-500/5 p-5 dark:bg-blue-950/20">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {activeScenarioResult.title} — Execution Trace
              </h3>
              <span className="font-mono text-xs font-medium text-blue-600 dark:text-blue-400">
                Verified Backend Run
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
              {activeScenarioResult.outcome}
            </p>

            <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
              {activeScenarioResult.transitions.map((t) => (
                <div
                  key={t.step}
                  className="rounded-lg border border-slate-200 bg-white p-3 text-xs dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="font-mono text-[11px] font-semibold text-blue-600 dark:text-blue-400">
                    Step {t.step} · Term {t.term} · Leader: {t.leaderId ?? 'None'}
                  </div>
                  <div className="mt-1 font-semibold text-slate-900 dark:text-slate-100">
                    {t.title}
                  </div>
                  <p className="mt-1 text-slate-600 dark:text-slate-300">{t.detail}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      <ConfirmDialog
        open={Boolean(confirmAction)}
        title={
          confirmAction?.type === 'reset-cluster'
            ? 'Reset Cluster to Initial State?'
            : confirmAction?.type === 'crash-leader'
              ? `Crash Active Leader ${confirmAction.nodeId}?`
              : confirmAction?.type === 'crash-multi'
                ? `Crash ${confirmAction.nodeIds.length} Selected Nodes?`
                : `Crash Node ${confirmAction?.type === 'crash-follower' ? confirmAction.nodeId : ''}?`
        }
        description={
          confirmAction?.type === 'reset-cluster'
            ? 'This restores all 5 nodes to healthy status, resets Term to 1 with NODE-01 as leader, clears partitions, and restores the 8 seeded baseline configurations.'
            : confirmAction?.type === 'crash-leader'
              ? 'Marking the current leader offline will halt heartbeats and trigger an automatic Raft leader election among remaining eligible nodes.'
              : 'Crashing nodes stops their replication. If healthy connected nodes fall below 3, cluster writes will be blocked until quorum is restored.'
        }
        confirmLabel={confirmAction?.type === 'reset-cluster' ? 'Reset Cluster' : 'Inject Fault'}
        variant={confirmAction?.type === 'reset-cluster' ? 'warning' : 'danger'}
        onConfirm={() => void handleConfirm()}
        onCancel={() => setConfirmAction(null)}
      />
    </div>
  );
}
