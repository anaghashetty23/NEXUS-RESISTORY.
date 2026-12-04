/**
 * @fileoverview Shared HTTP API Router for NEXUS REGISTRY.
 *
 * Used identically by:
 * - Vercel Serverless Function (`api/index.ts`)
 * - Local / AI Studio Express dev & preview server (`server.ts`)
 *
 * Enforces strict server-side input validation, recalculates all Raft quorum
 * and leader invariants on the server, and returns structured JSON responses.
 */

import {
  computeClusterMetrics,
  crashMultipleNodes,
  crashNode,
  createInitialClusterState,
  createPartition,
  isValidNodeId,
  proposeConfigurationDelete,
  proposeConfigurationWrite,
  restartNode,
  restoreAllNodes,
  restoreNetwork,
  runDemoScenario,
  sendHeartbeat,
  triggerElection,
} from '../core/raftEngine';
import {
  CLUSTER_NODE_IDS,
  ClusterState,
  ConfigValueType,
  DemoScenarioId,
  NodeId,
} from '../core/types';
import { askNexusCopilot, isGeminiConfigured } from './aiCopilot';
import {
  executeAtomicTransition,
  getPersistenceMode,
  isSupabaseConfigured,
  loadClusterState,
} from './supabaseStore';

export interface ApiRequest {
  method: string;
  path: string;
  body?: Record<string, unknown>;
}

export interface ApiResponse {
  status: number;
  body: unknown;
}

const VALID_VALUE_TYPES: readonly ConfigValueType[] = ['string', 'number', 'boolean', 'json'];
const VALID_DEMO_SCENARIOS: readonly DemoScenarioId[] = [
  'DEMO_1_LEADER_FAILURE',
  'DEMO_2_NETWORK_PARTITION',
  'DEMO_3_MINORITY_WRITE_REJECTION',
  'DEMO_4_NODE_RECOVERY',
  'DEMO_5_MULTIPLE_NODE_FAILURE',
  'DEMO_6_CONSISTENCY_VALIDATION',
];

function buildClusterEnvelope(state: ClusterState, extra?: Record<string, unknown>) {
  return {
    state,
    metrics: computeClusterMetrics(state),
    persistenceMode: getPersistenceMode(),
    supabaseConfigured: isSupabaseConfigured(),
    geminiConfigured: isGeminiConfigured(),
    ...extra,
  };
}

function parseNodeIdArray(raw: unknown): NodeId[] | null {
  if (!Array.isArray(raw)) return null;
  const result: NodeId[] = [];
  for (const item of raw) {
    if (typeof item !== 'string' || !isValidNodeId(item)) {
      return null;
    }
    result.push(item);
  }
  return result;
}

/**
 * Dispatches `/api/*` requests deterministically without relying on Express-only APIs,
 * ensuring full compatibility with Vercel Serverless Functions.
 */
export async function handleApiRequest(req: ApiRequest): Promise<ApiResponse> {
  const method = req.method.toUpperCase();
  const normalizedPath = req.path.replace(/^\/api/, '') || '/';
  const body = req.body ?? {};
  const demoState = body.demoState;

  try {
    // Health endpoint
    if (method === 'GET' && normalizedPath === '/health') {
      return {
        status: 200,
        body: {
          ok: true,
          service: 'nexus-registry',
          persistenceMode: getPersistenceMode(),
          supabaseConfigured: isSupabaseConfigured(),
          geminiConfigured: isGeminiConfigured(),
        },
      };
    }

    // Fetch authoritative cluster state
    if (method === 'GET' && normalizedPath === '/cluster') {
      const state = await loadClusterState();
      return { status: 200, body: buildClusterEnvelope(state) };
    }

    // Hydrate / sync local demo state (only active when Supabase is unconfigured)
    if (method === 'POST' && normalizedPath === '/cluster/hydrate') {
      const state = await loadClusterState(demoState);
      return { status: 200, body: buildClusterEnvelope(state) };
    }

    // Advance leader heartbeat & follower synchronization
    if (method === 'POST' && normalizedPath === '/cluster/heartbeat') {
      const { state } = await executeAtomicTransition(
        (current) => ({ nextState: sendHeartbeat(current), result: null }),
        demoState
      );
      return { status: 200, body: buildClusterEnvelope(state) };
    }

    // Trigger Raft Leader Election
    if (method === 'POST' && normalizedPath === '/cluster/election') {
      const candidateId = body.candidateId;
      if (candidateId !== undefined && (typeof candidateId !== 'string' || !isValidNodeId(candidateId))) {
        return {
          status: 400,
          body: { error: `Invalid candidateId "${String(candidateId)}". Must be one of ${CLUSTER_NODE_IDS.join(', ')}.` },
        };
      }
      const { state, result } = await executeAtomicTransition((current) => {
        const res = triggerElection(current, {
          preferredCandidateId: candidateId as NodeId | undefined,
        });
        return {
          nextState: res.state,
          result: {
            electedLeader: res.electedLeader,
            votesReceived: res.votesReceived,
            term: res.term,
          },
        };
      }, demoState);

      return { status: 200, body: buildClusterEnvelope(state, { election: result }) };
    }

    // Crash one or multiple nodes
    if (method === 'POST' && normalizedPath === '/cluster/crash') {
      const rawIds = body.nodeIds ?? (body.nodeId ? [body.nodeId] : null);
      const nodeIds = parseNodeIdArray(rawIds);
      if (!nodeIds || nodeIds.length === 0) {
        return {
          status: 400,
          body: { error: 'Provide a valid "nodeId" or non-empty "nodeIds" array (NODE-01 .. NODE-05).' },
        };
      }
      const { state } = await executeAtomicTransition(
        (current) => ({
          nextState: nodeIds.length === 1 ? crashNode(current, nodeIds[0]) : crashMultipleNodes(current, nodeIds),
          result: null,
        }),
        demoState
      );
      return { status: 200, body: buildClusterEnvelope(state) };
    }

    // Restart a node or restore all nodes
    if (method === 'POST' && normalizedPath === '/cluster/restart') {
      if (body.restoreAll === true) {
        const { state } = await executeAtomicTransition(
          (current) => ({ nextState: restoreAllNodes(current), result: null }),
          demoState
        );
        return { status: 200, body: buildClusterEnvelope(state) };
      }

      const nodeId = body.nodeId;
      if (typeof nodeId !== 'string' || !isValidNodeId(nodeId)) {
        return {
          status: 400,
          body: { error: `Invalid nodeId "${String(nodeId)}".` },
        };
      }

      const { state } = await executeAtomicTransition(
        (current) => ({ nextState: restartNode(current, nodeId), result: null }),
        demoState
      );
      return { status: 200, body: buildClusterEnvelope(state) };
    }

    // Create a network partition
    if (method === 'POST' && normalizedPath === '/cluster/partition') {
      const groupA = parseNodeIdArray(body.groupA);
      const groupB = parseNodeIdArray(body.groupB);
      const label = typeof body.label === 'string' ? body.label.slice(0, 80) : undefined;

      if (!groupA || !groupB) {
        return {
          status: 400,
          body: { error: 'Both groupA and groupB must be arrays of valid node IDs.' },
        };
      }

      const outcome = await executeAtomicTransition((current) => {
        const res = createPartition(current, groupA, groupB, label);
        return { nextState: res.state, result: { valid: res.valid, error: res.error } };
      }, demoState);

      if (!outcome.result.valid) {
        return { status: 400, body: { error: outcome.result.error } };
      }
      return { status: 200, body: buildClusterEnvelope(outcome.state) };
    }

    // Restore full network connectivity
    if (method === 'POST' && normalizedPath === '/cluster/restore-network') {
      const { state } = await executeAtomicTransition(
        (current) => ({ nextState: restoreNetwork(current), result: null }),
        demoState
      );
      return { status: 200, body: buildClusterEnvelope(state) };
    }

    // Reset cluster to clean initial 5-node state
    if (method === 'POST' && normalizedPath === '/cluster/reset') {
      const { state } = await executeAtomicTransition(
        () => ({ nextState: createInitialClusterState(), result: null }),
        demoState
      );
      return { status: 200, body: buildClusterEnvelope(state) };
    }

    // Get specific node details & log
    const nodeMatch = normalizedPath.match(/^\/nodes\/(NODE-0[1-5])$/);
    if (method === 'GET' && nodeMatch) {
      const nodeId = nodeMatch[1] as NodeId;
      const state = await loadClusterState();
      const node = state.nodes[nodeId];
      if (!node) {
        return { status: 404, body: { error: `Node ${nodeId} not found.` } };
      }
      return {
        status: 200,
        body: {
          node,
          links: state.networkLinks.filter((l) => l.source === nodeId || l.target === nodeId),
          recovery: state.recoveryRecords[nodeId] ?? null,
        },
      };
    }

    // Create or Update configuration key through Raft consensus
    if ((method === 'POST' || method === 'PUT') && normalizedPath === '/config') {
      const key = typeof body.key === 'string' ? body.key : '';
      const value = body.value !== undefined ? String(body.value) : '';
      const valueType = body.valueType as ConfigValueType;
      const category = typeof body.category === 'string' ? body.category : 'general';
      const description = typeof body.description === 'string' ? body.description : '';
      const sourcePartitionGroup =
        body.sourcePartitionGroup === 'A' || body.sourcePartitionGroup === 'B'
          ? body.sourcePartitionGroup
          : undefined;

      if (!VALID_VALUE_TYPES.includes(valueType)) {
        return {
          status: 400,
          body: { error: `Invalid valueType. Expected one of: ${VALID_VALUE_TYPES.join(', ')}.` },
        };
      }

      const { state, result } = await executeAtomicTransition((current) => {
        const writeRes = proposeConfigurationWrite(
          current,
          { key, value, valueType, category, description },
          { sourcePartitionGroup }
        );
        return { nextState: writeRes.state, result: writeRes };
      }, demoState);

      const status =
        result.accepted
          ? 200
          : result.reasonCode === 'VALIDATION_ERROR'
            ? 400
            : 409;

      return {
        status,
        body: buildClusterEnvelope(state, {
          mutation: {
            accepted: result.accepted,
            reasonCode: result.reasonCode,
            message: result.message,
            bannerMessage: result.bannerMessage,
            lifecycle: result.lifecycle,
            committedIndex: result.committedIndex,
          },
        }),
      };
    }

    // Delete configuration key through Raft consensus
    const deleteMatch = normalizedPath.match(/^\/config\/([^/]+)$/);
    if (method === 'DELETE' && deleteMatch) {
      const key = decodeURIComponent(deleteMatch[1]);
      const sourcePartitionGroup =
        body.sourcePartitionGroup === 'A' || body.sourcePartitionGroup === 'B'
          ? body.sourcePartitionGroup
          : undefined;

      const { state, result } = await executeAtomicTransition((current) => {
        const delRes = proposeConfigurationDelete(current, key, { sourcePartitionGroup });
        return { nextState: delRes.state, result: delRes };
      }, demoState);

      const status =
        result.accepted
          ? 200
          : result.reasonCode === 'VALIDATION_ERROR'
            ? 404
            : 409;

      return {
        status,
        body: buildClusterEnvelope(state, {
          mutation: {
            accepted: result.accepted,
            reasonCode: result.reasonCode,
            message: result.message,
            bannerMessage: result.bannerMessage,
            lifecycle: result.lifecycle,
            committedIndex: result.committedIndex,
          },
        }),
      };
    }

    // Run one of the 6 Judge Demo Scenarios
    const scenarioMatch = normalizedPath.match(/^\/scenarios\/([A-Z0-9_]+)$/);
    if (method === 'POST' && scenarioMatch) {
      const scenarioId = scenarioMatch[1] as DemoScenarioId;
      if (!VALID_DEMO_SCENARIOS.includes(scenarioId)) {
        return {
          status: 400,
          body: { error: `Unknown demo scenario "${scenarioId}".` },
        };
      }

      const { state, result } = await executeAtomicTransition((current) => {
        const scenarioRes = runDemoScenario(current, scenarioId);
        return { nextState: scenarioRes.state, result: scenarioRes };
      }, demoState);

      return {
        status: 200,
        body: buildClusterEnvelope(state, {
          scenario: {
            scenarioId: result.scenarioId,
            title: result.title,
            summary: result.summary,
            outcome: result.outcome,
            transitions: result.transitions,
          },
        }),
      };
    }

    // Clear audit events (retaining a fresh audit marker)
    if (method === 'DELETE' && normalizedPath === '/events') {
      const { state } = await executeAtomicTransition((current) => {
        const next = structuredClone(current);
        next.events = [
          {
            id: `evt-${Date.now()}`,
            timestamp: new Date().toISOString(),
            type: 'NODE_STARTED',
            nodeId: next.leaderId,
            description: 'Audit event timeline cleared by cluster operator.',
            severity: 'info',
            term: next.currentTerm,
            logIndex: next.commitIndex,
          },
        ];
        return { nextState: next, result: null };
      }, demoState);
      return { status: 200, body: buildClusterEnvelope(state) };
    }

    // Nexus AI Copilot endpoint
    if (method === 'POST' && normalizedPath === '/ai/copilot') {
      const question = typeof body.question === 'string' ? body.question.trim() : '';
      if (!question || question.length > 1000) {
        return {
          status: 400,
          body: { error: 'Please provide a question between 1 and 1000 characters.' },
        };
      }
      const state = await loadClusterState(demoState);
      const aiResponse = await askNexusCopilot(state, question);
      return { status: 200, body: aiResponse };
    }

    return {
      status: 404,
      body: { error: `API route not found: ${method} ${normalizedPath}` },
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected server error';
    return {
      status: 500,
      body: { error: message },
    };
  }
}
