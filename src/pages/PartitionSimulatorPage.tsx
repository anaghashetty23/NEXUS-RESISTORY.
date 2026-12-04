/**
 * @fileoverview Page 6 — Network Partition Simulator.
 * Demonstrates split-brain prevention and CAP theorem consistency over availability.
 * Allows custom or preset 2-group partitions, live write tests against either group,
 * and automatic reconciliation upon network restoration.
 */

import { useState } from 'react';
import { CheckCircle2, ShieldAlert, ShieldCheck, Split, Wifi } from 'lucide-react';
import { useCluster } from '../context/ClusterContext';
import { CLUSTER_NODE_IDS, NodeId } from '../core/types';

export function PartitionSimulatorPage() {
  const {
    clusterState,
    metrics,
    partitionCluster,
    healNetwork,
    saveConfig,
    mutating,
  } = useCluster();

  const [groupA, setGroupA] = useState<NodeId[]>(['NODE-01', 'NODE-02', 'NODE-03']);
  const [testBanner, setTestBanner] = useState<{
    accepted: boolean;
    title: string;
    detail: string;
  } | null>(null);

  if (!clusterState || !metrics) return null;

  const groupB = CLUSTER_NODE_IDS.filter((id) => !groupA.includes(id));

  const toggleNodeGroup = (id: NodeId) => {
    if (groupA.includes(id)) {
      if (groupA.length <= 1) return; // keep non-empty
      setGroupA((prev) => prev.filter((n) => n !== id));
    } else {
      if (groupA.length >= 4) return; // keep groupB non-empty
      setGroupA((prev) => [...prev, id]);
    }
  };

  const applyScenarioA = async () => {
    const a: NodeId[] = ['NODE-01', 'NODE-02', 'NODE-03'];
    const b: NodeId[] = ['NODE-04', 'NODE-05'];
    setGroupA(a);
    setTestBanner(null);
    await partitionCluster(a, b, 'Scenario A (3 vs 2)');
  };

  const applyScenarioB = async () => {
    const a: NodeId[] = ['NODE-01', 'NODE-02'];
    const b: NodeId[] = ['NODE-03', 'NODE-04', 'NODE-05'];
    setGroupA(a);
    setTestBanner(null);
    await partitionCluster(a, b, 'Scenario B (2 vs 3)');
  };

  const applyScenarioC = async () => {
    const leader = metrics.currentLeader ?? 'NODE-01';
    const a: NodeId[] = [leader];
    const b = CLUSTER_NODE_IDS.filter((id) => id !== leader);
    setGroupA(a);
    setTestBanner(null);
    await partitionCluster(a, b, `Scenario C (Isolate ${leader})`);
  };

  const handleTestPartitionWrite = async (targetGroup: 'A' | 'B') => {
    const res = await saveConfig(
      {
        key: `partition.probe_${targetGroup.toLowerCase()}`,
        value: `term-${metrics.currentTerm}-${Date.now().toString().slice(-4)}`,
        valueType: 'string',
        category: 'operations',
        description: `Probe write sent to Partition Group ${targetGroup}`,
      },
      targetGroup
    );
    if (res) {
      setTestBanner({
        accepted: res.accepted,
        title: res.accepted
          ? `GROUP ${targetGroup} WRITE COMMITTED (MAJORITY QUORUM)`
          : res.bannerMessage ?? 'QUORUM LOST — WRITE OPERATIONS BLOCKED',
        detail: res.message,
      });
    }
  };

  const activeGroupA = clusterState.partition.active ? clusterState.partition.groupA : groupA;
  const activeGroupB = clusterState.partition.active ? clusterState.partition.groupB : groupB;

  const onlineA = activeGroupA.filter((id) => clusterState.nodes[id].status !== 'OFFLINE');
  const onlineB = activeGroupB.filter((id) => clusterState.nodes[id].status !== 'OFFLINE');

  return (
    <div className="space-y-6">
      {/* Split-Brain / Quorum Status Banner */}
      {testBanner && (
        <div
          role="status"
          className={`flex items-start gap-3 rounded-xl border p-4 text-xs ${
            testBanner.accepted
              ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-900/70 dark:bg-emerald-950/40 dark:text-emerald-200'
              : 'border-red-300 bg-red-50 text-red-900 dark:border-red-900/70 dark:bg-red-950/40 dark:text-red-200'
          }`}
        >
          {testBanner.accepted ? (
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
          ) : (
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-red-600 dark:text-red-400" />
          )}
          <div>
            <div className="text-sm font-bold">{testBanner.title}</div>
            <p className="mt-1">{testBanner.detail}</p>
          </div>
        </div>
      )}

      {/* Predefined Scenarios + Custom Builder */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Partition Topology & Split-Brain Simulator
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Partition status:{' '}
              <span
                className={`font-semibold ${
                  clusterState.partition.active
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }`}
              >
                {clusterState.partition.active
                  ? `ACTIVE (${clusterState.partition.label})`
                  : 'FULL MESH CONNECTED'}
              </span>
            </p>
          </div>

          {clusterState.partition.active && (
            <button
              type="button"
              disabled={mutating}
              onClick={() => {
                setTestBanner(null);
                void healNetwork();
              }}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50 whitespace-nowrap"
            >
              <Wifi className="h-4 w-4" />
              <span>Restore Network & Reconcile</span>
            </button>
          )}
        </div>

        {/* Preset Scenario Buttons */}
        <div className="mt-4 flex flex-wrap gap-2.5">
          <button
            type="button"
            disabled={mutating}
            onClick={() => void applyScenarioA()}
            className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            Scenario A: [01,02,03] vs [04,05]
          </button>
          <button
            type="button"
            disabled={mutating}
            onClick={() => void applyScenarioB()}
            className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            Scenario B: [01,02] vs [03,04,05]
          </button>
          <button
            type="button"
            disabled={mutating}
            onClick={() => void applyScenarioC()}
            className="rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-medium text-amber-800 hover:bg-amber-100 disabled:opacity-50 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200"
          >
            Scenario C: Isolate Current Leader ({metrics.currentLeader ?? 'NODE-01'})
          </button>
        </div>

        {/* Custom Node Assignment */}
        <div className="mt-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Custom Membership (click nodes to swap between Group A and Group B)
            </span>
            <button
              type="button"
              disabled={mutating}
              onClick={() => {
                setTestBanner(null);
                void partitionCluster(groupA, groupB, `Custom (${groupA.length} vs ${groupB.length})`);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
            >
              <Split className="h-3.5 w-3.5" />
              <span>Apply Custom Partition</span>
            </button>
          </div>

          <div className="mt-2.5 flex flex-wrap gap-2">
            {CLUSTER_NODE_IDS.map((id) => {
              const inA = groupA.includes(id);
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => toggleNodeGroup(id)}
                  className={`rounded-lg border px-3 py-1.5 font-mono text-xs font-medium transition-colors ${
                    inA
                      ? 'border-blue-500 bg-blue-500/10 text-blue-600 dark:text-blue-400'
                      : 'border-amber-500 bg-amber-500/10 text-amber-600 dark:text-amber-400'
                  }`}
                >
                  {id} · Group {inA ? 'A' : 'B'}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Side-by-Side Visual Partition Groups */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {[
          {
            label: 'Partition Group A',
            groupKey: 'A' as const,
            nodes: activeGroupA,
            onlineCount: onlineA.length,
          },
          {
            label: 'Partition Group B',
            groupKey: 'B' as const,
            nodes: activeGroupB,
            onlineCount: onlineB.length,
          },
        ].map((grp) => {
          const hasQuorum = grp.onlineCount >= metrics.quorumSize;
          return (
            <div
              key={grp.groupKey}
              className={`rounded-xl border p-5 ${
                hasQuorum
                  ? 'border-emerald-500/50 bg-white dark:bg-slate-900'
                  : 'border-red-500/50 bg-white dark:bg-slate-900'
              }`}
            >
              <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {grp.label} ({grp.nodes.length} {grp.nodes.length === 1 ? 'node' : 'nodes'})
                  </h3>
                  <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {grp.onlineCount}/{metrics.totalNodes} online · Quorum requires{' '}
                    {metrics.quorumSize}
                  </div>
                </div>
                <span
                  className={`inline-flex items-center gap-1 font-mono text-xs font-semibold ${
                    hasQuorum
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-red-600 dark:text-red-400'
                  }`}
                >
                  {hasQuorum ? (
                    <>
                      <ShieldCheck className="h-4 w-4" /> QUORUM OK
                    </>
                  ) : (
                    <>
                      <ShieldAlert className="h-4 w-4" /> MINORITY (BLOCKED)
                    </>
                  )}
                </span>
              </div>

              <div className="mt-4 space-y-2">
                {grp.nodes.map((id) => {
                  const n = clusterState.nodes[id];
                  const isLegitLeader = n.id === metrics.currentLeader;
                  const isStaleLeader = n.role === 'LEADER' && n.id !== metrics.currentLeader;
                  return (
                    <div
                      key={id}
                      className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-800"
                    >
                      <div>
                        <span className="font-mono font-semibold">{n.id}</span>
                        <span className="ml-2 text-slate-500 dark:text-slate-400">
                          {n.role} · Term {n.currentTerm}
                        </span>
                      </div>
                      <span
                        className={`font-mono text-[11px] font-semibold ${
                          n.status === 'OFFLINE'
                            ? 'text-red-600 dark:text-red-400'
                            : isStaleLeader
                              ? 'text-amber-600 dark:text-amber-400'
                              : isLegitLeader
                                ? 'text-blue-600 dark:text-blue-400'
                                : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {n.status === 'OFFLINE'
                          ? 'OFFLINE'
                          : isStaleLeader
                            ? 'STALE LEADER (BLOCKED)'
                            : isLegitLeader
                              ? 'ACTIVE LEADER'
                              : `COMMIT #${n.commitIndex}`}
                      </span>
                    </div>
                  );
                })}
              </div>

              <button
                type="button"
                disabled={mutating}
                onClick={() => void handleTestPartitionWrite(grp.groupKey)}
                className={`mt-4 w-full rounded-lg px-4 py-2 text-xs font-medium text-white transition-colors disabled:opacity-50 ${
                  hasQuorum
                    ? 'bg-emerald-600 hover:bg-emerald-700'
                    : 'bg-red-600 hover:bg-red-700'
                }`}
              >
                Test Write from Group {grp.groupKey}
              </button>
            </div>
          );
        })}
      </section>

      {/* CAP Theorem & Split-Brain Safety Explanation */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 text-xs leading-relaxed text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          CAP Theorem & Split-Brain Prevention Architecture
        </h3>
        <p className="mt-2">
          During a network partition (P), a distributed configuration registry must choose between
          Consistency (C) and Availability (A) for minority partitions. NEXUS REGISTRY strictly
          enforces <strong>CP (Consistency over Write Availability)</strong> via Raft quorum
          intersection: for 5 nodes, any write requires acknowledgement from at least{' '}
          <span className="font-mono font-semibold">3 nodes</span>. Because two disjoint partitions
          cannot both contain 3 nodes, at most one side can elect a leader and commit entries. An
          isolated old leader in a minority group is rejected both by insufficient quorum and stale
          election term checks.
        </p>
      </section>
    </div>
  );
}
