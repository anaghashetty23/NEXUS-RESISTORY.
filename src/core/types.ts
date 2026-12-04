/**
 * @fileoverview Core TypeScript domain types for NEXUS REGISTRY.
 * Defines the deterministic Raft consensus state machine structures,
 * configuration registry entries, network partition topology, audit events,
 * and API response contracts shared across frontend and serverless handlers.
 */

export type NodeId = 'NODE-01' | 'NODE-02' | 'NODE-03' | 'NODE-04' | 'NODE-05';

export const CLUSTER_NODE_IDS: readonly NodeId[] = [
  'NODE-01',
  'NODE-02',
  'NODE-03',
  'NODE-04',
  'NODE-05',
] as const;

export type NodeRole = 'LEADER' | 'FOLLOWER' | 'CANDIDATE';

export type NodeStatus = 'HEALTHY' | 'OFFLINE' | 'RECOVERING';

export type SyncStatus = 'IN_SYNC' | 'LAGGING' | 'RECOVERING' | 'DISCONNECTED';

export type ConfigValueType = 'string' | 'number' | 'boolean' | 'json';

export type LogOperation = 'SET' | 'DELETE' | 'NOOP';

export type EventSeverity = 'info' | 'success' | 'warning' | 'error';

export type EventType =
  | 'NODE_STARTED'
  | 'NODE_STOPPED'
  | 'LEADER_ELECTED'
  | 'ELECTION_STARTED'
  | 'VOTE_GRANTED'
  | 'VOTE_REJECTED'
  | 'HEARTBEAT_RECEIVED'
  | 'NETWORK_PARTITION_CREATED'
  | 'NETWORK_RESTORED'
  | 'CONFIGURATION_CREATED'
  | 'CONFIGURATION_UPDATED'
  | 'CONFIGURATION_DELETED'
  | 'LOG_REPLICATED'
  | 'ENTRY_COMMITTED'
  | 'QUORUM_LOST'
  | 'NODE_RECOVERED'
  | 'SYNCHRONIZATION_COMPLETED'
  | 'WRITE_REJECTED';

export interface RaftLogEntry {
  index: number;
  term: number;
  operation: LogOperation;
  key: string;
  value: string | null;
  valueType: ConfigValueType;
  category: string;
  description?: string;
  committed: boolean;
  timestamp: string;
}

export interface ClusterNode {
  id: NodeId;
  label: string;
  region: string;
  role: NodeRole;
  status: NodeStatus;
  currentTerm: number;
  votedFor: NodeId | null;
  /** Term in which `votedFor` was recorded; enforces at-most-one-vote-per-term */
  votedInTerm: number;
  log: RaftLogEntry[];
  commitIndex: number;
  lastApplied: number;
  lastHeartbeat: string;
  lastSyncTime: string;
  replicationLag: number;
  syncStatus: SyncStatus;
  /** Next log index leader will send to this follower (Raft nextIndex) */
  nextIndex: number;
  /** Highest log index known to be replicated on this follower (Raft matchIndex) */
  matchIndex: number;
}

export interface ConfigEntry {
  key: string;
  value: string;
  valueType: ConfigValueType;
  category: string;
  description: string;
  version: number;
  committedIndex: number;
  updatedByLeader: NodeId | null;
  updatedAt: string;
}

export interface ConfigVersionRecord {
  id: string;
  key: string;
  value: string | null;
  valueType: ConfigValueType;
  category: string;
  operation: 'CREATE' | 'UPDATE' | 'DELETE';
  version: number;
  term: number;
  logIndex: number;
  committedAt: string;
}

export interface NetworkLink {
  id: string;
  source: NodeId;
  target: NodeId;
  connected: boolean;
  partitioned: boolean;
  latencyMs: number;
}

export interface PartitionConfig {
  active: boolean;
  label: string | null;
  groupA: NodeId[];
  groupB: NodeId[];
  createdAt: string | null;
}

export interface ClusterEvent {
  id: string;
  timestamp: string;
  type: EventType;
  nodeId: NodeId | null;
  description: string;
  severity: EventSeverity;
  term: number | null;
  logIndex: number | null;
}

export interface RecoveryProgress {
  nodeId: NodeId;
  status: 'RECOVERING' | 'SYNCHRONIZED';
  leaderId: NodeId | null;
  lastKnownIndex: number;
  targetCommitIndex: number;
  missingEntries: number;
  syncedEntries: number;
  progressPercent: number;
  startedAt: string;
  completedAt: string | null;
}

export interface TelemetryPoint {
  timestamp: string;
  label: string;
  healthyNodes: number;
  commitIndex: number;
  replicationHealthPercent: number;
  term: number;
}

export interface WriteLifecycleStep {
  step: number;
  name: string;
  status: 'completed' | 'failed' | 'skipped';
  detail: string;
  timestamp: string;
}

export interface ClusterState {
  clusterId: string;
  clusterName: string;
  stateVersion: number;
  currentTerm: number;
  leaderId: NodeId | null;
  commitIndex: number;
  lastApplied: number;
  quorumSize: number;
  nodes: Record<NodeId, ClusterNode>;
  configurations: Record<string, ConfigEntry>;
  configurationHistory: ConfigVersionRecord[];
  networkLinks: NetworkLink[];
  partition: PartitionConfig;
  events: ClusterEvent[];
  recoveryRecords: Record<string, RecoveryProgress>;
  telemetryHistory: TelemetryPoint[];
  lastWriteLifecycle: WriteLifecycleStep[] | null;
  lastUpdatedAt: string;
}

export interface ClusterMetricsSummary {
  totalNodes: number;
  healthyNodes: number;
  failedNodes: number;
  recoveringNodes: number;
  currentLeader: NodeId | null;
  currentTerm: number;
  quorumSize: number;
  reachableFromLeader: number;
  quorumAvailable: boolean;
  quorumStatusLabel: 'QUORUM HEALTHY' | 'DEGRADED (QUORUM INTACT)' | 'QUORUM LOST';
  committedLogIndex: number;
  replicationHealthPercent: number;
  partitionActive: boolean;
}

export interface ConfigMutationInput {
  key: string;
  value: string;
  valueType: ConfigValueType;
  category: string;
  description?: string;
}

export interface WriteMutationResult {
  accepted: boolean;
  reasonCode:
    | 'COMMITTED'
    | 'NO_LEADER'
    | 'QUORUM_LOST'
    | 'MINORITY_PARTITION_REJECTED'
    | 'STALE_LEADER_REJECTED'
    | 'VALIDATION_ERROR';
  message: string;
  bannerMessage?: string;
  lifecycle: WriteLifecycleStep[];
  committedIndex: number | null;
  state: ClusterState;
}

export type DemoScenarioId =
  | 'DEMO_1_LEADER_FAILURE'
  | 'DEMO_2_NETWORK_PARTITION'
  | 'DEMO_3_MINORITY_WRITE_REJECTION'
  | 'DEMO_4_NODE_RECOVERY'
  | 'DEMO_5_MULTIPLE_NODE_FAILURE'
  | 'DEMO_6_CONSISTENCY_VALIDATION';

export interface DemoScenarioTransition {
  step: number;
  title: string;
  detail: string;
  term: number;
  leaderId: NodeId | null;
  commitIndex: number;
  quorumAvailable: boolean;
}

export interface DemoScenarioResult {
  scenarioId: DemoScenarioId;
  title: string;
  summary: string;
  outcome: string;
  transitions: DemoScenarioTransition[];
  state: ClusterState;
}

export type PersistenceMode = 'supabase' | 'local-demo';

export interface ApiClusterResponse {
  state: ClusterState;
  metrics: ClusterMetricsSummary;
  persistenceMode: PersistenceMode;
  supabaseConfigured: boolean;
  geminiConfigured: boolean;
}

export interface AiCopilotResponse {
  answer: string;
  source: 'gemini' | 'deterministic-fallback';
  model: string;
  groundedMetrics: ClusterMetricsSummary;
  warnings?: string[];
}
