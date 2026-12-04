/**
 * @fileoverview Frontend HTTP Client for NEXUS REGISTRY `/api/*` endpoints.
 *
 * Persistence Architecture:
 * - Always calls deployment-compatible relative paths (`/api/*`) with no hardcoded localhost.
 * - In Production Mode (`persistenceMode === 'supabase'`), authoritative state lives in
 *   Supabase PostgreSQL and `localStorage` is not used as source of truth.
 * - In Local Demo Mode (`persistenceMode === 'local-demo'`), persists the server-returned
 *   `ClusterState` snapshot in `localStorage` (`nexus_registry_demo_state_v1`) so browser
 *   reloads and stateless Vercel cold starts retain demonstration progress seamlessly, while
 *   still sending every operation through backend Raft validation.
 */

import {
  AiCopilotResponse,
  ApiClusterResponse,
  ClusterState,
  ConfigMutationInput,
  DemoScenarioId,
  DemoScenarioResult,
  NodeId,
  WriteMutationResult,
} from '../core/types';

const DEMO_STORAGE_KEY = 'nexus_registry_demo_state_v1';

export function readStoredDemoState(): ClusterState | null {
  try {
    const raw = window.localStorage.getItem(DEMO_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ClusterState;
    if (!parsed || !parsed.nodes || !parsed.configurations) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function writeStoredDemoState(state: ClusterState): void {
  try {
    window.localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors safely
  }
}

export function clearStoredDemoState(): void {
  try {
    window.localStorage.removeItem(DEMO_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

async function apiRequest<T>(
  url: string,
  options: {
    method?: string;
    body?: Record<string, unknown>;
    includeDemoState?: boolean;
  } = {}
): Promise<T> {
  const method = options.method ?? 'GET';
  const storedDemo = options.includeDemoState !== false ? readStoredDemoState() : null;

  const payload =
    method === 'GET'
      ? undefined
      : JSON.stringify({
          ...(options.body ?? {}),
          ...(storedDemo ? { demoState: storedDemo } : {}),
        });

  const response = await fetch(url, {
    method,
    headers: {
      'Content-Type': 'application/json',
    },
    body: payload,
  });

  const data = await response.json();

  // Persist authoritative server response when operating in Local Demo Mode
  if (data && data.persistenceMode === 'local-demo' && data.state) {
    writeStoredDemoState(data.state as ClusterState);
  }

  if (!response.ok && !data?.mutation) {
    throw new Error(data?.error || `Request failed with status ${response.status}`);
  }

  return data as T;
}

export async function fetchClusterState(): Promise<ApiClusterResponse> {
  const initial = await apiRequest<ApiClusterResponse>('/api/cluster', {
    method: 'GET',
    includeDemoState: false,
  });

  // If running in Local Demo Mode and browser already holds prior demo state, hydrate the server pipeline
  if (initial.persistenceMode === 'local-demo') {
    const localSnapshot = readStoredDemoState();
    if (localSnapshot) {
      return apiRequest<ApiClusterResponse>('/api/cluster/hydrate', {
        method: 'POST',
        body: { demoState: localSnapshot },
        includeDemoState: false,
      });
    }
    writeStoredDemoState(initial.state);
  }

  return initial;
}

export async function sendClusterHeartbeat(): Promise<ApiClusterResponse> {
  return apiRequest<ApiClusterResponse>('/api/cluster/heartbeat', {
    method: 'POST',
  });
}

export async function triggerClusterElection(candidateId?: NodeId): Promise<
  ApiClusterResponse & {
    election: { electedLeader: NodeId | null; votesReceived: number; term: number };
  }
> {
  return apiRequest('/api/cluster/election', {
    method: 'POST',
    body: candidateId ? { candidateId } : {},
  });
}

export async function crashClusterNodes(nodeIds: NodeId[]): Promise<ApiClusterResponse> {
  return apiRequest<ApiClusterResponse>('/api/cluster/crash', {
    method: 'POST',
    body: { nodeIds },
  });
}

export async function restartClusterNode(nodeId: NodeId): Promise<ApiClusterResponse> {
  return apiRequest<ApiClusterResponse>('/api/cluster/restart', {
    method: 'POST',
    body: { nodeId },
  });
}

export async function restoreAllClusterNodes(): Promise<ApiClusterResponse> {
  return apiRequest<ApiClusterResponse>('/api/cluster/restart', {
    method: 'POST',
    body: { restoreAll: true },
  });
}

export async function createNetworkPartition(
  groupA: NodeId[],
  groupB: NodeId[],
  label?: string
): Promise<ApiClusterResponse> {
  return apiRequest<ApiClusterResponse>('/api/cluster/partition', {
    method: 'POST',
    body: { groupA, groupB, label },
  });
}

export async function restoreClusterNetwork(): Promise<ApiClusterResponse> {
  return apiRequest<ApiClusterResponse>('/api/cluster/restore-network', {
    method: 'POST',
  });
}

export async function resetClusterState(): Promise<ApiClusterResponse> {
  clearStoredDemoState();
  return apiRequest<ApiClusterResponse>('/api/cluster/reset', {
    method: 'POST',
    includeDemoState: false,
  });
}

export async function clearClusterEvents(): Promise<ApiClusterResponse> {
  return apiRequest<ApiClusterResponse>('/api/events', {
    method: 'DELETE',
  });
}

export async function writeConfiguration(
  input: ConfigMutationInput,
  sourcePartitionGroup?: 'A' | 'B'
): Promise<
  ApiClusterResponse & {
    mutation: Omit<WriteMutationResult, 'state'>;
  }
> {
  return apiRequest('/api/config', {
    method: 'POST',
    body: {
      ...input,
      ...(sourcePartitionGroup ? { sourcePartitionGroup } : {}),
    },
  });
}

export async function deleteConfiguration(
  key: string,
  sourcePartitionGroup?: 'A' | 'B'
): Promise<
  ApiClusterResponse & {
    mutation: Omit<WriteMutationResult, 'state'>;
  }
> {
  return apiRequest(`/api/config/${encodeURIComponent(key)}`, {
    method: 'DELETE',
    body: sourcePartitionGroup ? { sourcePartitionGroup } : {},
  });
}

export async function executeDemoScenario(scenarioId: DemoScenarioId): Promise<
  ApiClusterResponse & {
    scenario: Omit<DemoScenarioResult, 'state'>;
  }
> {
  return apiRequest(`/api/scenarios/${scenarioId}`, {
    method: 'POST',
  });
}

export async function queryAiCopilot(question: string): Promise<AiCopilotResponse> {
  const storedDemo = readStoredDemoState();
  const response = await fetch('/api/ai/copilot', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      question,
      ...(storedDemo ? { demoState: storedDemo } : {}),
    }),
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data?.error || 'AI Copilot request failed');
  }
  return data as AiCopilotResponse;
}
