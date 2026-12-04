/**
 * @fileoverview Server-side Nexus AI Copilot powered by Google GenAI SDK (`gemini-4-hydrogen`).
 *
 * Security & Grounding Guarantees:
 * - Reads `GEMINI_API_KEY` strictly on the server via `process.env`. Never exposed to client JS.
 * - Injects a structured snapshot of the actual ClusterState (nodes, terms, leader, quorum,
 *   partitions, replication lag, events, recovery status) into every prompt.
 * - Falls back cleanly to a deterministic rule-based cluster diagnostic engine if
 *   `GEMINI_API_KEY` is unconfigured or the upstream Gemini API is unreachable.
 */

import { GoogleGenAI } from '@google/genai';
import { computeClusterMetrics } from '../core/raftEngine';
import { CLUSTER_NODE_IDS, AiCopilotResponse, ClusterState } from '../core/types';

const GEMINI_MODEL = 'gemini-4-hydrogen';

export function isGeminiConfigured(): boolean {
  const key = process.env.GEMINI_API_KEY?.trim();
  return Boolean(key && key !== 'MY_GEMINI_API_KEY' && key.length > 10);
}

/**
 * Extracts a compact, strictly factual snapshot of the cluster for AI grounding.
 */
function buildGroundedClusterContext(state: ClusterState) {
  const metrics = computeClusterMetrics(state);
  const nodes = CLUSTER_NODE_IDS.map((id) => {
    const n = state.nodes[id];
    const lastEntry = n.log[n.log.length - 1];
    return {
      id: n.id,
      region: n.region,
      role: n.role,
      status: n.status,
      term: n.currentTerm,
      votedFor: n.votedFor,
      lastLogIndex: lastEntry?.index ?? 0,
      commitIndex: n.commitIndex,
      lastApplied: n.lastApplied,
      replicationLag: n.replicationLag,
      syncStatus: n.syncStatus,
      lastHeartbeat: n.lastHeartbeat,
    };
  });

  return {
    clusterName: state.clusterName,
    metrics,
    partition: state.partition,
    nodes,
    configurationKeysCount: Object.keys(state.configurations).length,
    configurationsSample: Object.values(state.configurations).map((c) => ({
      key: c.key,
      value: c.value,
      type: c.valueType,
      version: c.version,
      committedIndex: c.committedIndex,
    })),
    recoveryRecords: Object.values(state.recoveryRecords),
    recentEvents: state.events.slice(0, 15).map((e) => ({
      timestamp: e.timestamp,
      type: e.type,
      nodeId: e.nodeId,
      severity: e.severity,
      term: e.term,
      logIndex: e.logIndex,
      description: e.description,
    })),
  };
}

/**
 * Deterministic diagnostic fallback when Gemini API key is missing or unavailable.
 * Analyzes the exact live ClusterState so users still receive grounded, factual explanations.
 */
export function generateDeterministicDiagnostics(
  state: ClusterState,
  question: string
): string {
  const q = question.toLowerCase();
  const metrics = computeClusterMetrics(state);
  const allNodes = CLUSTER_NODE_IDS.map((id) => state.nodes[id]);
  const offlineNodes = allNodes.filter((n) => n.status === 'OFFLINE');
  const laggingNodes = allNodes.filter((n) => n.replicationLag > 0);
  const recentFailures = state.events.filter((e) => e.severity === 'error' || e.type === 'WRITE_REJECTED').slice(0, 4);
  const lastElection = state.events.find((e) => e.type === 'LEADER_ELECTED');

  if (q.includes('healthy') || q.includes('status') || q.includes('overview')) {
    const statusLine = metrics.quorumAvailable
      ? metrics.healthyNodes === 5
        ? `The cluster is fully healthy. All 5 nodes are online under Leader ${metrics.currentLeader} in Term ${metrics.currentTerm}, with commit index #${metrics.committedLogIndex} and ${metrics.replicationHealthPercent}% replication health.`
        : `The cluster is degraded but operational (quorum intact). ${metrics.healthyNodes}/5 nodes are healthy under Leader ${metrics.currentLeader} in Term ${metrics.currentTerm}. Offline node(s): ${offlineNodes.map((n) => n.id).join(', ') || 'none'}.`
      : `CRITICAL: Quorum is LOST (${metrics.healthyNodes}/5 nodes healthy, ${metrics.reachableFromLeader} reachable from leader, requires ${metrics.quorumSize}). Write operations are currently blocked to preserve Raft consistency.`;
    const partNote = state.partition.active
      ? ` Active partition (${state.partition.label}): Group A [${state.partition.groupA.join(', ')}] vs Group B [${state.partition.groupB.join(', ')}].`
      : '';
    return `${statusLine}${partNote}`;
  }

  if (q.includes('elected') || q.includes('leader')) {
    if (!metrics.currentLeader) {
      return `There is currently no active leader in Term ${metrics.currentTerm} because fewer than ${metrics.quorumSize} connected nodes are available to form a majority quorum.`;
    }
    const detail = lastElection
      ? lastElection.description
      : `${metrics.currentLeader} leads Term ${metrics.currentTerm}.`;
    return `Current leader is ${metrics.currentLeader} (Term ${metrics.currentTerm}, commit index #${metrics.committedLogIndex}). ${detail} Under Raft rules, a candidate wins leadership only after receiving >= ${metrics.quorumSize} votes in the current term with a log at least as up-to-date as a majority of voters.`;
  }

  if (q.includes('fail') || q.includes('rejected') || q.includes('write')) {
    if (recentFailures.length === 0) {
      return `No recent write failures or error events are recorded in the current audit log. Quorum is ${metrics.quorumAvailable ? 'available' : 'unavailable'} (${metrics.reachableFromLeader}/${metrics.totalNodes} reachable nodes, needs ${metrics.quorumSize}).`;
    }
    return `Most recent failure/rejection events:\n${recentFailures
      .map((e) => `- [${e.type}] ${e.description} (Term ${e.term ?? state.currentTerm})`)
      .join('\n')}\nBecause NEXUS REGISTRY prioritizes Consistency over Availability during partitions (CAP CP), writes without a ${metrics.quorumSize}-node majority quorum or targeting a stale leader are rejected.`;
  }

  if (q.includes('partition') || q.includes('split-brain') || q.includes('split brain')) {
    if (!state.partition.active) {
      return `No network partition is currently active; all ${metrics.healthyNodes} online nodes share full mesh connectivity. Split-brain is prevented by requiring a strict majority quorum of ${metrics.quorumSize} out of 5 nodes for both elections and log commits—two disjoint groups can never both reach 3 nodes simultaneously.`;
    }
    return `Active Network Partition (${state.partition.label}): Group A = [${state.partition.groupA.join(', ')}], Group B = [${state.partition.groupB.join(', ')}]. Only the partition containing >= ${metrics.quorumSize} online nodes can elect/retain a valid leader (${metrics.currentLeader ?? 'none'}) and commit entries. Minority partition writes are blocked to guarantee zero conflicting committed states.`;
  }

  if (q.includes('crash') || q.includes('two additional') || q.includes('impact')) {
    const remainingIfTwoCrash = Math.max(0, metrics.healthyNodes - 2);
    const willHaveQuorum = remainingIfTwoCrash >= metrics.quorumSize;
    return `Currently ${metrics.healthyNodes}/5 nodes are healthy (quorum requires ${metrics.quorumSize}). If 2 additional nodes crash, ${remainingIfTwoCrash} healthy node(s) would remain, which ${
      willHaveQuorum
        ? 'still meets the 3-node quorum threshold (writes remain available).'
        : 'falls below the 3-node majority quorum, causing immediate write blocking (QUORUM LOST) until nodes recover.'
    }`;
  }

  if (q.includes('behind') || q.includes('lag') || q.includes('recover') || q.includes('sync')) {
    if (laggingNodes.length === 0 && offlineNodes.length === 0) {
      return `All 5 nodes are synchronized at commit index #${metrics.committedLogIndex} with 0 replication lag.`;
    }
    const parts: string[] = [];
    if (offlineNodes.length > 0) {
      parts.push(`Offline nodes: ${offlineNodes.map((n) => `${n.id} (stopped at index #${n.commitIndex})`).join(', ')}.`);
    }
    if (laggingNodes.length > 0) {
      parts.push(`Lagging nodes: ${laggingNodes.map((n) => `${n.id} (lag: ${n.replicationLag} entries)`).join(', ')}.`);
    }
    return `${parts.join(' ')} Restart offline nodes or restore network connectivity so Leader ${metrics.currentLeader ?? '(pending election)'} can replicate missing committed entries up to #${metrics.committedLogIndex}.`;
  }

  if (q.includes('quorum') || q.includes('how many')) {
    return `In this 5-node Raft cluster, majority quorum is floor(5 / 2) + 1 = ${metrics.quorumSize} nodes. Currently ${metrics.reachableFromLeader}/5 nodes are reachable from ${metrics.currentLeader ?? 'no active leader'}, so quorum is ${metrics.quorumAvailable ? 'AVAILABLE' : 'UNAVAILABLE'}.`;
  }

  if (q.includes('restore') || q.includes('fix') || q.includes('what should')) {
    const steps: string[] = [];
    if (state.partition.active) {
      steps.push('1. Restore Network Connectivity in the Network Partition Simulator to reconcile split partitions and step down any stale leaders.');
    }
    if (offlineNodes.length > 0) {
      steps.push(`${steps.length + 1}. Restart offline node(s) (${offlineNodes.map((n) => n.id).join(', ')}) via Fault Injection Lab or Cluster Topology so they synchronize missing committed logs.`);
    }
    if (!metrics.currentLeader && metrics.healthyNodes >= metrics.quorumSize) {
      steps.push(`${steps.length + 1}. Trigger a Leader Election to establish a Term ${metrics.currentTerm + 1} leader.`);
    }
    if (steps.length === 0) {
      return `Cluster is already in a healthy steady state under Leader ${metrics.currentLeader} (Term ${metrics.currentTerm}, commit index #${metrics.committedLogIndex}). No remediation required.`;
    }
    return `Recommended recovery actions:\n${steps.join('\n')}`;
  }

  // Default incident/summary response grounded in recent events
  const summaryLines = state.events
    .slice(0, 5)
    .map((e) => `- [${e.type}] ${e.description}`)
    .join('\n');
  return `Cluster Summary (${metrics.quorumStatusLabel}): Leader=${metrics.currentLeader ?? 'None'}, Term=${metrics.currentTerm}, Healthy=${metrics.healthyNodes}/5, CommitIndex=#${metrics.committedLogIndex}, ReplicationHealth=${metrics.replicationHealthPercent}%.\n\nRecent Events:\n${summaryLines}`;
}

/**
 * Queries Gemini (`gemini-4-hydrogen`) with the live cluster snapshot,
 * falling back cleanly to deterministic diagnostics if Gemini is unavailable.
 */
export async function askNexusCopilot(
  state: ClusterState,
  question: string
): Promise<AiCopilotResponse> {
  const metrics = computeClusterMetrics(state);
  const snapshot = buildGroundedClusterContext(state);

  if (!isGeminiConfigured()) {
    return {
      answer: generateDeterministicDiagnostics(state, question),
      source: 'deterministic-fallback',
      model: 'deterministic-diagnostics-v1',
      groundedMetrics: metrics,
      warnings: [
        'GEMINI_API_KEY is not configured in server environment variables; using built-in deterministic cluster diagnostics.',
      ],
    };
  }

  try {
    const ai = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY!.trim(),
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const systemInstruction = `You are Nexus AI Copilot, a senior distributed systems reliability engineer analyzing the live state of NEXUS REGISTRY (a 5-node Raft consensus configuration & service registry).

STRICT GROUNDING RULES:
1. Base every claim strictly on the supplied JSON cluster snapshot.
2. NEVER invent node statuses, election terms, vote counts, log indexes, or events not present in the snapshot.
3. If data requested by the user is not present in the snapshot, clearly state what is missing.
4. Keep explanations crisp, technical, and concise (under 180 words unless summarizing multiple incidents). Use plain text or concise bullet points without heavy markdown clutter.`;

    const prompt = `LIVE CLUSTER SNAPSHOT:
${JSON.stringify(snapshot, null, 2)}

OPERATOR QUESTION:
${question}`;

    const response = await Promise.race([
      ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: prompt,
        config: {
          systemInstruction,
        },
      }),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Gemini API timeout after 8000ms')), 8000)
      ),
    ]);

    const text = response.text?.trim();
    if (!text) {
      throw new Error('Empty response received from Gemini API.');
    }

    return {
      answer: text,
      source: 'gemini',
      model: GEMINI_MODEL,
      groundedMetrics: metrics,
    };
  } catch (err) {
    const errMessage = err instanceof Error ? err.message : 'Unknown Gemini API error';
    return {
      answer: generateDeterministicDiagnostics(state, question),
      source: 'deterministic-fallback',
      model: 'deterministic-diagnostics-v1',
      groundedMetrics: metrics,
      warnings: [
        `Gemini API request fell back to deterministic diagnostics (${errMessage}).`,
      ],
    };
  }
}
