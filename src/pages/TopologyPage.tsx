/**
 * @fileoverview Page 2 — Interactive Cluster Topology (React Flow).
 * Places the active leader at the center where possible, visualizes blue animated
 * replication links, red disconnected/partitioned links, gray inactive links, and
 * provides a detailed node inspector with crash/restart/election actions.
 */

import { useMemo } from 'react';
import {
  Background,
  Controls,
  Edge,
  Handle,
  Node,
  NodeProps,
  Position,
  ReactFlow,
} from '@xyflow/react';
import { Power, RefreshCw, ShieldAlert, Vote } from 'lucide-react';
import { useCluster } from '../context/ClusterContext';
import { CLUSTER_NODE_IDS, ClusterNode, NodeId } from '../core/types';

interface RaftNodeData extends Record<string, unknown> {
  node: ClusterNode;
  selected: boolean;
  onSelect: (id: NodeId) => void;
}

function RaftNodeCard({ data }: NodeProps<Node<RaftNodeData>>) {
  const { node, selected, onSelect } = data;
  const lastLog = node.log[node.log.length - 1];

  let borderClass = 'border-emerald-500/70 bg-white dark:bg-slate-900';
  let roleColor = 'text-emerald-600 dark:text-emerald-400';

  if (node.status === 'OFFLINE') {
    borderClass = 'border-red-500/80 bg-red-50 dark:bg-slate-900';
    roleColor = 'text-red-600 dark:text-red-400';
  } else if (node.status === 'RECOVERING' || node.role === 'CANDIDATE') {
    borderClass = 'border-amber-500/80 bg-amber-50 dark:bg-slate-900';
    roleColor = 'text-amber-600 dark:text-amber-400';
  } else if (node.role === 'LEADER') {
    borderClass = 'border-blue-500 bg-blue-50 dark:bg-slate-900';
    roleColor = 'text-blue-600 dark:text-blue-400';
  } else if (node.syncStatus === 'DISCONNECTED') {
    borderClass = 'border-slate-400 bg-slate-100 dark:border-slate-600 dark:bg-slate-900';
    roleColor = 'text-slate-600 dark:text-slate-400';
  }

  return (
    <button
      type="button"
      onClick={() => onSelect(node.id)}
      className={`w-52 rounded-xl border-2 p-3 text-left shadow-sm transition-all ${borderClass} ${
        selected ? 'ring-2 ring-blue-500 ring-offset-2 dark:ring-offset-slate-950' : ''
      }`}
    >
      <Handle type="target" position={Position.Top} className="opacity-0" />
      <Handle type="source" position={Position.Bottom} className="opacity-0" />
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-xs font-bold text-slate-900 dark:text-slate-100">
          {node.id}
        </span>
        <span className={`font-mono text-[11px] font-semibold ${roleColor}`}>{node.role}</span>
      </div>
      <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
        {node.status} · {node.region}
      </div>
      <div className="mt-2 grid grid-cols-3 gap-1 border-t border-slate-200/80 pt-2 font-mono text-[11px] text-slate-600 dark:border-slate-700/70 dark:text-slate-300 tabular-nums">
        <div>T:{node.currentTerm}</div>
        <div>L:#{lastLog?.index ?? 0}</div>
        <div>C:#{node.commitIndex}</div>
      </div>
    </button>
  );
}

const nodeTypes = {
  raftNode: RaftNodeCard,
};

export function TopologyPage() {
  const {
    clusterState,
    selectedNodeId,
    setSelectedNodeId,
    crashNodes,
    restartNodeById,
    runElection,
    mutating,
    theme,
  } = useCluster();

  // Position active leader at center (360, 220) and place remaining nodes symmetrically around it
  const { rfNodes, rfEdges } = useMemo(() => {
    if (!clusterState) return { rfNodes: [], rfEdges: [] };

    const leaderId = clusterState.leaderId;
    const outerSlots = [
      { x: 100, y: 60 },
      { x: 620, y: 60 },
      { x: 620, y: 380 },
      { x: 100, y: 380 },
    ];
    const centerSlot = { x: 360, y: 220 };

    const otherIds = CLUSTER_NODE_IDS.filter((id) => id !== leaderId);

    const nodes: Node<RaftNodeData>[] = CLUSTER_NODE_IDS.map((id) => {
      let position = centerSlot;
      if (leaderId && id !== leaderId) {
        const idx = otherIds.indexOf(id);
        position = outerSlots[idx] ?? centerSlot;
      } else if (!leaderId) {
        const idx = CLUSTER_NODE_IDS.indexOf(id);
        position = idx === 0 ? centerSlot : outerSlots[idx - 1];
      }

      return {
        id,
        type: 'raftNode',
        position,
        data: {
          node: clusterState.nodes[id],
          selected: selectedNodeId === id,
          onSelect: setSelectedNodeId,
        },
      };
    });

    const edges: Edge[] = clusterState.networkLinks.map((link) => {
      const involvesLeader =
        clusterState.leaderId === link.source || clusterState.leaderId === link.target;
      const bothOffline =
        clusterState.nodes[link.source].status === 'OFFLINE' &&
        clusterState.nodes[link.target].status === 'OFFLINE';

      let stroke = '#64748b'; // gray inactive
      let animated = false;
      let label: string | undefined;

      if (link.partitioned || !link.connected) {
        stroke = '#ef4444'; // red disconnected
        label = link.partitioned ? 'partitioned' : 'offline';
      } else if (involvesLeader) {
        stroke = '#3b82f6'; // blue animated replication
        animated = true;
      } else if (bothOffline) {
        stroke = '#64748b';
      } else {
        stroke = '#10b981';
      }

      return {
        id: link.id,
        source: link.source,
        target: link.target,
        animated,
        label,
        labelStyle: { fontSize: 10, fill: stroke },
        style: {
          stroke,
          strokeWidth: involvesLeader && link.connected ? 2.5 : 1.5,
          strokeDasharray: !link.connected ? '5 5' : undefined,
        },
      };
    });

    return { rfNodes: nodes, rfEdges: edges };
  }, [clusterState, selectedNodeId, setSelectedNodeId]);

  if (!clusterState) return null;

  const selectedNode = clusterState.nodes[selectedNodeId];
  const nodeLinks = clusterState.networkLinks.filter(
    (l) => l.source === selectedNodeId || l.target === selectedNodeId
  );

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
      {/* React Flow Canvas */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 xl:col-span-2">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Interactive 5-Node Raft Topology
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Blue animated edges indicate active leader replication · Red dashed edges indicate
              disconnected or partitioned links.
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400">
            <span className="text-blue-600 dark:text-blue-400 font-medium">Blue: Leader Link</span>
            <span className="text-emerald-600 dark:text-emerald-400 font-medium">
              Green: Mesh Peer
            </span>
            <span className="text-red-600 dark:text-red-400 font-medium">Red: Disconnected</span>
          </div>
        </div>

        <div
          data-testid="react-flow-topology"
          className="h-[520px] w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950"
        >
          <ReactFlow
            nodes={rfNodes}
            edges={rfEdges}
            nodeTypes={nodeTypes}
            fitView
            fitViewOptions={{ padding: 0.22 }}
            onNodeClick={(_evt, node) => setSelectedNodeId(node.id as NodeId)}
          >
            <Background gap={20} size={1} />
            <Controls />
          </ReactFlow>
        </div>
      </div>

      {/* Detailed Node Inspector */}
      <div className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
          <div>
            <div className="font-mono text-base font-bold text-slate-900 dark:text-slate-100">
              {selectedNode.id}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {selectedNode.region} · {selectedNode.role} · {selectedNode.status}
            </div>
          </div>
          <span
            className={`font-mono text-xs font-semibold ${
              selectedNode.status === 'OFFLINE'
                ? 'text-red-600 dark:text-red-400'
                : selectedNode.role === 'LEADER'
                  ? 'text-blue-600 dark:text-blue-400'
                  : 'text-emerald-600 dark:text-emerald-400'
            }`}
          >
            Term {selectedNode.currentTerm}
          </span>
        </div>

        {/* Node State Details */}
        <dl className="grid grid-cols-2 gap-3 text-xs">
          <div className="rounded-lg border border-slate-200 p-2.5 dark:border-slate-800">
            <dt className="text-slate-500 dark:text-slate-400">Commit Index</dt>
            <dd className="mt-0.5 font-mono text-sm font-semibold tabular-nums">
              #{selectedNode.commitIndex}
            </dd>
          </div>
          <div className="rounded-lg border border-slate-200 p-2.5 dark:border-slate-800">
            <dt className="text-slate-500 dark:text-slate-400">Last Applied</dt>
            <dd className="mt-0.5 font-mono text-sm font-semibold tabular-nums">
              #{selectedNode.lastApplied}
            </dd>
          </div>
          <div className="rounded-lg border border-slate-200 p-2.5 dark:border-slate-800">
            <dt className="text-slate-500 dark:text-slate-400">Voted For</dt>
            <dd className="mt-0.5 font-mono text-sm font-semibold">
              {selectedNode.votedFor ?? 'None'} (T{selectedNode.votedInTerm})
            </dd>
          </div>
          <div className="rounded-lg border border-slate-200 p-2.5 dark:border-slate-800">
            <dt className="text-slate-500 dark:text-slate-400">Sync Status</dt>
            <dd className="mt-0.5 font-mono text-sm font-semibold">{selectedNode.syncStatus}</dd>
          </div>
        </dl>

        {/* Actions */}
        <div className="flex flex-wrap gap-2">
          {selectedNode.status === 'OFFLINE' ? (
            <button
              type="button"
              disabled={mutating}
              onClick={() => void restartNodeById(selectedNode.id)}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50 whitespace-nowrap"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Restart & Recover Node</span>
            </button>
          ) : (
            <>
              <button
                type="button"
                disabled={mutating}
                onClick={() => void crashNodes([selectedNode.id])}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-red-600 px-3 py-2 text-xs font-medium text-white hover:bg-red-700 disabled:opacity-50 whitespace-nowrap"
              >
                <Power className="h-3.5 w-3.5" />
                <span>Crash {selectedNode.id}</span>
              </button>
              <button
                type="button"
                disabled={mutating || selectedNode.role === 'LEADER'}
                onClick={() => void runElection(selectedNode.id)}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                <Vote className="h-3.5 w-3.5" />
                <span>Start Election</span>
              </button>
            </>
          )}
        </div>

        {/* Connectivity Matrix */}
        <div>
          <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            Peer Link Connectivity
          </h3>
          <div className="mt-2 space-y-1.5">
            {nodeLinks.map((link) => {
              const peer = link.source === selectedNodeId ? link.target : link.source;
              return (
                <div
                  key={link.id}
                  className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-1.5 text-xs dark:border-slate-800"
                >
                  <span className="font-mono font-medium">{peer}</span>
                  <span
                    className={`font-mono text-[11px] font-semibold ${
                      link.connected
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    {link.connected
                      ? `CONNECTED (${link.latencyMs}ms)`
                      : link.partitioned
                        ? 'PARTITIONED'
                        : 'LINK DOWN'}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Node Replicated Log */}
        <div className="min-h-0 flex-1">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Replicated WAL ({selectedNode.log.length} entries)
            </h3>
            {selectedNode.replicationLag > 0 && (
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-600 dark:text-amber-400">
                <ShieldAlert className="h-3 w-3" />
                Lag: {selectedNode.replicationLag}
              </span>
            )}
          </div>
          <div className="mt-2 max-h-52 space-y-1.5 overflow-y-auto pr-1">
            {[...selectedNode.log].reverse().map((entry) => (
              <div
                key={entry.index}
                className="rounded-lg border border-slate-200 px-2.5 py-2 text-xs dark:border-slate-800"
              >
                <div className="flex items-center justify-between font-mono text-[11px]">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    #{entry.index} · T{entry.term} · {entry.operation}
                  </span>
                  <span
                    className={
                      entry.committed
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-amber-600 dark:text-amber-400'
                    }
                  >
                    {entry.committed ? 'COMMITTED' : 'UNCOMMITTED'}
                  </span>
                </div>
                <div className="mt-0.5 truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">
                  {entry.key} {entry.value !== null ? `= ${entry.value}` : ''}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
