/**
 * @fileoverview Shared Cluster Context & Polling Orchestrator.
 *
 * Synchronizes all 9 dashboard views against a single authoritative ClusterState
 * fetched from `/api/cluster` and updated via configurable HTTP polling (no WebSockets).
 */

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  ClusterMetricsSummary,
  ClusterState,
  ConfigMutationInput,
  DemoScenarioId,
  DemoScenarioResult,
  NodeId,
  PersistenceMode,
  WriteMutationResult,
} from '../core/types';
import {
  clearClusterEvents,
  crashClusterNodes,
  createNetworkPartition,
  deleteConfiguration,
  executeDemoScenario,
  fetchClusterState,
  resetClusterState,
  restartClusterNode,
  restoreAllClusterNodes,
  restoreClusterNetwork,
  sendClusterHeartbeat,
  triggerClusterElection,
  writeConfiguration,
} from '../services/clusterApi';

export type PageId =
  | 'overview'
  | 'topology'
  | 'registry'
  | 'replication'
  | 'fault-lab'
  | 'partitions'
  | 'timeline'
  | 'copilot'
  | 'settings';

export interface ToastNotification {
  id: string;
  title: string;
  detail: string;
  severity: 'info' | 'success' | 'warning' | 'error';
  timestamp: string;
}

interface ClusterContextValue {
  activePage: PageId;
  setActivePage: (page: PageId) => void;
  selectedNodeId: NodeId;
  setSelectedNodeId: (id: NodeId) => void;
  clusterState: ClusterState | null;
  metrics: ClusterMetricsSummary | null;
  persistenceMode: PersistenceMode;
  supabaseConfigured: boolean;
  geminiConfigured: boolean;
  loading: boolean;
  mutating: boolean;
  error: string | null;
  theme: 'dark' | 'light';
  toggleTheme: () => void;
  pollingMs: number;
  setPollingMs: (ms: number) => void;
  notifications: ToastNotification[];
  dismissNotification: (id: string) => void;
  clearNotifications: () => void;
  refreshState: (withHeartbeat?: boolean) => Promise<void>;
  runElection: (candidateId?: NodeId) => Promise<void>;
  crashNodes: (nodeIds: NodeId[]) => Promise<void>;
  restartNodeById: (nodeId: NodeId) => Promise<void>;
  restoreAll: () => Promise<void>;
  partitionCluster: (groupA: NodeId[], groupB: NodeId[], label?: string) => Promise<void>;
  healNetwork: () => Promise<void>;
  resetCluster: () => Promise<void>;
  clearAuditEvents: () => Promise<void>;
  saveConfig: (
    input: ConfigMutationInput,
    sourcePartitionGroup?: 'A' | 'B'
  ) => Promise<Omit<WriteMutationResult, 'state'> | null>;
  removeConfig: (
    key: string,
    sourcePartitionGroup?: 'A' | 'B'
  ) => Promise<Omit<WriteMutationResult, 'state'> | null>;
  runScenario: (id: DemoScenarioId) => Promise<Omit<DemoScenarioResult, 'state'> | null>;
}

const ClusterContext = createContext<ClusterContextValue | null>(null);

export function ClusterProvider({ children }: { children: React.ReactNode }) {
  const [activePage, setActivePage] = useState<PageId>('overview');
  const [selectedNodeId, setSelectedNodeId] = useState<NodeId>('NODE-01');
  const [clusterState, setClusterState] = useState<ClusterState | null>(null);
  const [metrics, setMetrics] = useState<ClusterMetricsSummary | null>(null);
  const [persistenceMode, setPersistenceMode] = useState<PersistenceMode>('local-demo');
  const [supabaseConfigured, setSupabaseConfigured] = useState(false);
  const [geminiConfigured, setGeminiConfigured] = useState(false);
  const [loading, setLoading] = useState(true);
  const [mutating, setMutating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pollingMs, setPollingMs] = useState<number>(4000);
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    try {
      const saved = window.localStorage.getItem('nexus_theme');
      return saved === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });
  const [notifications, setNotifications] = useState<ToastNotification[]>([]);

  const isPollingInFlight = useRef(false);

  // Sync Tailwind dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      window.localStorage.setItem('nexus_theme', theme);
    } catch {
      // Ignore
    }
  }, [theme]);

  const pushNotification = useCallback(
    (title: string, detail: string, severity: ToastNotification['severity'] = 'info') => {
      const item: ToastNotification = {
        id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title,
        detail,
        severity,
        timestamp: new Date().toISOString(),
      };
      setNotifications((prev) => [item, ...prev].slice(0, 15));
    },
    []
  );

  const applyEnvelope = useCallback(
    (res: {
      state: ClusterState;
      metrics: ClusterMetricsSummary;
      persistenceMode: PersistenceMode;
      supabaseConfigured: boolean;
      geminiConfigured: boolean;
    }) => {
      setClusterState(res.state);
      setMetrics(res.metrics);
      setPersistenceMode(res.persistenceMode);
      setSupabaseConfigured(res.supabaseConfigured);
      setGeminiConfigured(res.geminiConfigured);
      setError(null);
    },
    []
  );

  const refreshState = useCallback(
    async (withHeartbeat = false) => {
      if (isPollingInFlight.current) return;
      isPollingInFlight.current = true;
      try {
        const res = withHeartbeat ? await sendClusterHeartbeat() : await fetchClusterState();
        applyEnvelope(res);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to synchronize cluster state';
        setError(msg);
      } finally {
        isPollingInFlight.current = false;
        setLoading(false);
      }
    },
    [applyEnvelope]
  );

  // Initial load + configurable polling loop
  useEffect(() => {
    void refreshState(false);
  }, [refreshState]);

  useEffect(() => {
    if (pollingMs <= 0) return;
    const timer = window.setInterval(() => {
      void refreshState(true);
    }, pollingMs);
    return () => window.clearInterval(timer);
  }, [pollingMs, refreshState]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const dismissNotification = useCallback((id: string) => {
    setNotifications((prev) => prev.filter((n) => n.id !== id));
  }, []);

  const clearNotifications = useCallback(() => {
    setNotifications([]);
  }, []);

  const runElection = useCallback(
    async (candidateId?: NodeId) => {
      setMutating(true);
      try {
        const res = await triggerClusterElection(candidateId);
        applyEnvelope(res);
        pushNotification(
          res.election.electedLeader ? 'Leader Elected' : 'Election Failed',
          res.election.electedLeader
            ? `${res.election.electedLeader} won Term ${res.election.term} with ${res.election.votesReceived} votes.`
            : `Election in Term ${res.election.term} failed (${res.election.votesReceived} votes; quorum requires 3).`,
          res.election.electedLeader ? 'success' : 'error'
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Election error';
        setError(msg);
        pushNotification('Election Error', msg, 'error');
      } finally {
        setMutating(false);
      }
    },
    [applyEnvelope, pushNotification]
  );

  const crashNodes = useCallback(
    async (nodeIds: NodeId[]) => {
      setMutating(true);
      try {
        const res = await crashClusterNodes(nodeIds);
        applyEnvelope(res);
        pushNotification(
          'Fault Injected',
          `Marked ${nodeIds.join(', ')} OFFLINE. Active Leader: ${res.metrics.currentLeader ?? 'None (Quorum Lost)'}.`,
          res.metrics.quorumAvailable ? 'warning' : 'error'
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Crash simulation failed';
        setError(msg);
        pushNotification('Fault Injection Failed', msg, 'error');
      } finally {
        setMutating(false);
      }
    },
    [applyEnvelope, pushNotification]
  );

  const restartNodeById = useCallback(
    async (nodeId: NodeId) => {
      setMutating(true);
      try {
        const res = await restartClusterNode(nodeId);
        applyEnvelope(res);
        pushNotification(
          'Node Recovered',
          `${nodeId} restarted and synchronized committed logs to index #${res.metrics.committedLogIndex}.`,
          'success'
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Node restart failed';
        setError(msg);
        pushNotification('Restart Failed', msg, 'error');
      } finally {
        setMutating(false);
      }
    },
    [applyEnvelope, pushNotification]
  );

  const restoreAll = useCallback(async () => {
    setMutating(true);
    try {
      const res = await restoreAllClusterNodes();
      applyEnvelope(res);
      pushNotification(
        'All Nodes Restored',
        `All 5 nodes online under Leader ${res.metrics.currentLeader ?? 'Pending'} (Term ${res.metrics.currentTerm}).`,
        'success'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Restore failed';
      setError(msg);
      pushNotification('Restore Failed', msg, 'error');
    } finally {
      setMutating(false);
    }
  }, [applyEnvelope, pushNotification]);

  const partitionCluster = useCallback(
    async (groupA: NodeId[], groupB: NodeId[], label?: string) => {
      setMutating(true);
      try {
        const res = await createNetworkPartition(groupA, groupB, label);
        applyEnvelope(res);
        pushNotification(
          'Network Partition Active',
          `Split [${groupA.join(', ')}] vs [${groupB.join(', ')}].`,
          'warning'
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Partition creation failed';
        setError(msg);
        pushNotification('Partition Failed', msg, 'error');
      } finally {
        setMutating(false);
      }
    },
    [applyEnvelope, pushNotification]
  );

  const healNetwork = useCallback(async () => {
    setMutating(true);
    try {
      const res = await restoreClusterNetwork();
      applyEnvelope(res);
      pushNotification(
        'Network Restored',
        `Partitions cleared; logs reconciled across healthy nodes at commit index #${res.metrics.committedLogIndex}.`,
        'success'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Network heal failed';
      setError(msg);
      pushNotification('Restore Network Failed', msg, 'error');
    } finally {
      setMutating(false);
    }
  }, [applyEnvelope, pushNotification]);

  const resetCluster = useCallback(async () => {
    setMutating(true);
    try {
      const res = await resetClusterState();
      applyEnvelope(res);
      pushNotification(
        'Cluster Reset',
        'Reset to clean 5-node cluster (NODE-01 Leader, Term 1, 8 seeded configurations).',
        'info'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Cluster reset failed';
      setError(msg);
      pushNotification('Reset Failed', msg, 'error');
    } finally {
      setMutating(false);
    }
  }, [applyEnvelope, pushNotification]);

  const clearAuditEvents = useCallback(async () => {
    setMutating(true);
    try {
      const res = await clearClusterEvents();
      applyEnvelope(res);
      pushNotification('Timeline Cleared', 'Audit timeline cleared by operator.', 'info');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Clear events failed';
      setError(msg);
    } finally {
      setMutating(false);
    }
  }, [applyEnvelope, pushNotification]);

  const saveConfig = useCallback(
    async (input: ConfigMutationInput, sourcePartitionGroup?: 'A' | 'B') => {
      setMutating(true);
      try {
        const res = await writeConfiguration(input, sourcePartitionGroup);
        applyEnvelope(res);
        pushNotification(
          res.mutation.accepted ? 'Configuration Committed' : 'Write Rejected',
          res.mutation.message,
          res.mutation.accepted ? 'success' : 'error'
        );
        return res.mutation;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Configuration write failed';
        setError(msg);
        pushNotification('Write Error', msg, 'error');
        return null;
      } finally {
        setMutating(false);
      }
    },
    [applyEnvelope, pushNotification]
  );

  const removeConfig = useCallback(
    async (key: string, sourcePartitionGroup?: 'A' | 'B') => {
      setMutating(true);
      try {
        const res = await deleteConfiguration(key, sourcePartitionGroup);
        applyEnvelope(res);
        pushNotification(
          res.mutation.accepted ? 'Configuration Deleted' : 'Delete Rejected',
          res.mutation.message,
          res.mutation.accepted ? 'warning' : 'error'
        );
        return res.mutation;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Delete failed';
        setError(msg);
        pushNotification('Delete Error', msg, 'error');
        return null;
      } finally {
        setMutating(false);
      }
    },
    [applyEnvelope, pushNotification]
  );

  const runScenario = useCallback(
    async (id: DemoScenarioId) => {
      setMutating(true);
      try {
        const res = await executeDemoScenario(id);
        applyEnvelope(res);
        pushNotification(res.scenario.title, res.scenario.outcome, 'info');
        return res.scenario;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Scenario execution failed';
        setError(msg);
        pushNotification('Scenario Error', msg, 'error');
        return null;
      } finally {
        setMutating(false);
      }
    },
    [applyEnvelope, pushNotification]
  );

  return (
    <ClusterContext.Provider
      value={{
        activePage,
        setActivePage,
        selectedNodeId,
        setSelectedNodeId,
        clusterState,
        metrics,
        persistenceMode,
        supabaseConfigured,
        geminiConfigured,
        loading,
        mutating,
        error,
        theme,
        toggleTheme,
        pollingMs,
        setPollingMs,
        notifications,
        dismissNotification,
        clearNotifications,
        refreshState,
        runElection,
        crashNodes,
        restartNodeById,
        restoreAll,
        partitionCluster,
        healNetwork,
        resetCluster,
        clearAuditEvents,
        saveConfig,
        removeConfig,
        runScenario,
      }}
    >
      {children}
    </ClusterContext.Provider>
  );
}

export function useCluster(): ClusterContextValue {
  const ctx = useContext(ClusterContext);
  if (!ctx) {
    throw new Error('useCluster must be used within a ClusterProvider');
  }
  return ctx;
}
