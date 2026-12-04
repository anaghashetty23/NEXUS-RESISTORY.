/**
 * @fileoverview Interactive 5-Node Raft Topology Canvas for the Overview Dashboard.
 * Uses responsive percentage coordinates so all 5 nodes fit cleanly with zero horizontal clipping.
 */

import { CLUSTER_NODE_IDS, ClusterNode, ClusterState, NodeId } from '../core/types';

interface MiniTopologyProps {
  state: ClusterState;
  onSelectNode: (nodeId: NodeId) => void;
}

// Normalized coordinates in a 1000x420 SVG coordinate space with generous margins for card widths
const NODE_POSITIONS: Record<NodeId, { x: number; y: number }> = {
  'NODE-01': { x: 500, y: 74 },
  'NODE-02': { x: 825, y: 185 },
  'NODE-03': { x: 705, y: 344 },
  'NODE-04': { x: 295, y: 344 },
  'NODE-05': { x: 175, y: 185 },
};

function getNodeVisualPalette(node: ClusterNode) {
  if (node.status === 'OFFLINE') {
    return {
      border: 'border-red-500/80',
      bg: 'bg-red-50 dark:bg-slate-900',
      accentText: 'text-red-600 dark:text-red-400',
      label: 'Offline',
    };
  }
  if (node.status === 'RECOVERING' || node.role === 'CANDIDATE') {
    return {
      border: 'border-amber-500/80',
      bg: 'bg-amber-50 dark:bg-slate-900',
      accentText: 'text-amber-600 dark:text-amber-400',
      label: node.role === 'CANDIDATE' ? 'Candidate' : 'Recovering',
    };
  }
  if (node.role === 'LEADER') {
    return {
      border: 'border-blue-500',
      bg: 'bg-blue-50 dark:bg-slate-900',
      accentText: 'text-blue-600 dark:text-blue-400',
      label: 'Leader',
    };
  }
  if (node.syncStatus === 'DISCONNECTED') {
    return {
      border: 'border-slate-400 dark:border-slate-600',
      bg: 'bg-slate-100 dark:bg-slate-900',
      accentText: 'text-slate-600 dark:text-slate-400',
      label: 'Partitioned',
    };
  }
  return {
    border: 'border-emerald-500/70',
    bg: 'bg-white dark:bg-slate-900',
    accentText: 'text-emerald-600 dark:text-emerald-400',
    label: 'Healthy Follower',
  };
}

export function MiniTopology({ state, onSelectNode }: MiniTopologyProps) {
  return (
    <div className="relative w-full overflow-x-auto rounded-xl bg-slate-50 p-3 dark:bg-slate-950/70">
      <div className="relative mx-auto h-[410px] min-w-[560px] w-full">
        <svg
          viewBox="0 0 1000 420"
          preserveAspectRatio="none"
          className="h-full w-full"
          aria-label="Live 5-node Raft cluster topology graph"
        >
          <defs>
            <style>{`
              @keyframes raftFlow {
                to {
                  stroke-dashoffset: -24;
                }
              }
              .raft-edge-active {
                stroke-dasharray: 6 6;
                animation: raftFlow 1.4s linear infinite;
              }
              @media (prefers-reduced-motion: reduce) {
                .raft-edge-active {
                  animation: none;
                }
              }
            `}</style>
          </defs>

          {state.networkLinks.map((link) => {
            const p1 = NODE_POSITIONS[link.source];
            const p2 = NODE_POSITIONS[link.target];
            const involvesLeader =
              state.leaderId === link.source || state.leaderId === link.target;

            let stroke = '#64748b';
            let strokeWidth = 1.5;
            let className = '';
            let opacity = 0.35;

            if (link.partitioned || !link.connected) {
              stroke = '#ef4444';
              strokeWidth = 1.75;
              opacity = 0.45;
            } else if (involvesLeader) {
              stroke = '#3b82f6';
              strokeWidth = 2.4;
              className = 'raft-edge-active';
              opacity = 0.85;
            } else {
              stroke = '#10b981';
              opacity = 0.45;
            }

            return (
              <line
                key={link.id}
                x1={p1.x}
                y1={p1.y}
                x2={p2.x}
                y2={p2.y}
                stroke={stroke}
                strokeWidth={strokeWidth}
                strokeOpacity={opacity}
                strokeDasharray={link.partitioned || !link.connected ? '4 4' : undefined}
                className={className}
              />
            );
          })}
        </svg>

        {CLUSTER_NODE_IDS.map((nodeId) => {
          const node = state.nodes[nodeId];
          const pos = NODE_POSITIONS[nodeId];
          const palette = getNodeVisualPalette(node);
          const lastIndex = node.log[node.log.length - 1]?.index ?? 0;

          return (
            <button
              key={nodeId}
              type="button"
              onClick={() => onSelectNode(nodeId)}
              style={{
                left: `${(pos.x / 1000) * 100}%`,
                top: `${(pos.y / 420) * 100}%`,
              }}
              className={`absolute w-36 sm:w-40 -translate-x-1/2 -translate-y-1/2 rounded-xl border p-2.5 text-left transition-transform hover:scale-[1.02] focus-visible:outline-2 focus-visible:outline-blue-500 ${palette.border} ${palette.bg}`}
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {node.id}
                </span>
                <span className={`text-[10px] font-semibold ${palette.accentText}`}>
                  {node.role}
                </span>
              </div>
              <div className="mt-0.5 truncate text-[11px] text-slate-600 dark:text-slate-300">
                {palette.label} · T{node.currentTerm}
              </div>
              <div className="mt-2 flex items-center justify-between border-t border-slate-200/70 pt-1.5 font-mono text-[10px] text-slate-500 dark:border-slate-700/60 dark:text-slate-400 tabular-nums">
                <span>Log #{lastIndex}</span>
                <span>Commit #{node.commitIndex}</span>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
