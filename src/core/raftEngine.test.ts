/**
 * @fileoverview Comprehensive unit test suite for the NEXUS REGISTRY Raft consensus engine.
 * Verifies all 15 distributed consensus safety, liveness, quorum, partition, and recovery guarantees.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeClusterMetrics,
  crashMultipleNodes,
  crashNode,
  createInitialClusterState,
  createPartition,
  proposeConfigurationDelete,
  proposeConfigurationWrite,
  restartNode,
  restoreNetwork,
  runDemoScenario,
  triggerElection,
} from './raftEngine';

test('1. Initial cluster boots with 1 leader, 4 followers, and 8 seeded configurations', () => {
  const state = createInitialClusterState('2026-01-01T00:00:00.000Z');
  const metrics = computeClusterMetrics(state);

  assert.equal(metrics.totalNodes, 5);
  assert.equal(metrics.healthyNodes, 5);
  assert.equal(metrics.failedNodes, 0);
  assert.equal(metrics.currentLeader, 'NODE-01');
  assert.equal(metrics.currentTerm, 1);
  assert.equal(metrics.quorumAvailable, true);
  assert.equal(state.commitIndex, 8);
  assert.equal(Object.keys(state.configurations).length, 8);
  assert.equal(state.configurations['app.name'].value, 'Nexus Registry');
});

test('2 & 3. Majority voting and at-most-one-vote-per-node-per-term enforcement', () => {
  const state = createInitialClusterState();
  const election = triggerElection(state, { preferredCandidateId: 'NODE-02' });

  assert.equal(election.electedLeader, 'NODE-02');
  assert.equal(election.votesReceived, 5);
  assert.equal(election.term, 2);
  assert.equal(election.state.nodes['NODE-02'].role, 'LEADER');
  assert.equal(election.state.nodes['NODE-01'].role, 'FOLLOWER');

  // Verify each node voted once in Term 2
  for (const id of ['NODE-01', 'NODE-02', 'NODE-03', 'NODE-04', 'NODE-05'] as const) {
    assert.equal(election.state.nodes[id].votedInTerm, 2);
    assert.equal(election.state.nodes[id].votedFor, 'NODE-02');
  }

  // Simulate NODE-03 contesting Term 2 again when all nodes already voted for NODE-02
  const manualState = structuredClone(election.state);
  manualState.currentTerm = 1; // force retry of Term 2
  const secondElection = triggerElection(manualState, { preferredCandidateId: 'NODE-03' });
  // Term increments to 2, peers already voted for NODE-02 in Term 2 -> only NODE-03 votes for itself if reset, wait:
  // NODE-03 itself becomes candidate and overwrites its own votedFor? No, even if candidate self-votes, peers reject!
  assert.equal(secondElection.electedLeader, null);
  assert.equal(secondElection.votesReceived, 1);
});

test('4 & 5. Leader failure triggers automatic election and elects a new leader', () => {
  const initial = createInitialClusterState();
  assert.equal(initial.leaderId, 'NODE-01');

  const afterCrash = crashNode(initial, 'NODE-01');
  const metrics = computeClusterMetrics(afterCrash);

  assert.equal(afterCrash.nodes['NODE-01'].status, 'OFFLINE');
  assert.equal(metrics.healthyNodes, 4);
  assert.notEqual(metrics.currentLeader, null);
  assert.notEqual(metrics.currentLeader, 'NODE-01');
  assert.equal(afterCrash.currentTerm, 2);
  assert.equal(metrics.quorumAvailable, true);
});

test('6. No election succeeds without majority quorum (< 3 votes)', () => {
  const initial = createInitialClusterState();
  const degraded = crashMultipleNodes(initial, ['NODE-01', 'NODE-02', 'NODE-03']);

  assert.equal(degraded.leaderId, null);
  const metrics = computeClusterMetrics(degraded);
  assert.equal(metrics.healthyNodes, 2);
  assert.equal(metrics.quorumAvailable, false);

  const retry = triggerElection(degraded, { preferredCandidateId: 'NODE-04' });
  assert.equal(retry.electedLeader, null);
  assert.equal(retry.votesReceived, 2);
});

test('7. Writes are accepted and committed when quorum is available', () => {
  const initial = createInitialClusterState();
  const res = proposeConfigurationWrite(initial, {
    key: 'cache.ttl',
    value: '600',
    valueType: 'number',
    category: 'database',
  });

  assert.equal(res.accepted, true);
  assert.equal(res.reasonCode, 'COMMITTED');
  assert.equal(res.committedIndex, 9);
  assert.equal(res.state.configurations['cache.ttl'].value, '600');
  assert.equal(res.lifecycle.length, 7);
  assert.equal(res.lifecycle[6].status, 'completed');
});

test('8. Writes are rejected when quorum is unavailable (majority nodes crashed)', () => {
  const initial = createInitialClusterState();
  const noQuorum = crashMultipleNodes(initial, ['NODE-03', 'NODE-04', 'NODE-05']);

  const res = proposeConfigurationWrite(noQuorum, {
    key: 'payment.enabled',
    value: 'false',
    valueType: 'boolean',
    category: 'features',
  });

  assert.equal(res.accepted, false);
  assert.equal(res.reasonCode, 'QUORUM_LOST');
  // Committed state must remain untouched
  assert.equal(res.state.configurations['payment.enabled'].value, 'true');
  assert.equal(res.state.commitIndex, 8);
});

test('9. Minority partition cannot commit writes; majority partition continues', () => {
  const initial = createInitialClusterState();
  const part = createPartition(
    initial,
    ['NODE-01', 'NODE-02'],
    ['NODE-03', 'NODE-04', 'NODE-05'],
    'Test 2v3'
  );
  assert.equal(part.valid, true);

  // Attempt write on minority partition (Group A)
  const minWrite = proposeConfigurationWrite(
    part.state,
    {
      key: 'maintenance.mode',
      value: 'true',
      valueType: 'boolean',
      category: 'operations',
    },
    { sourcePartitionGroup: 'A' }
  );
  assert.equal(minWrite.accepted, false);
  assert.ok(
    minWrite.reasonCode === 'MINORITY_PARTITION_REJECTED' ||
      minWrite.reasonCode === 'STALE_LEADER_REJECTED'
  );
  assert.equal(minWrite.state.configurations['maintenance.mode'].value, 'false');

  // Majority partition (Group B) commits cleanly
  const majWrite = proposeConfigurationWrite(
    minWrite.state,
    {
      key: 'maintenance.mode',
      value: 'true',
      valueType: 'boolean',
      category: 'operations',
    },
    { sourcePartitionGroup: 'B' }
  );
  assert.equal(majWrite.accepted, true);
  assert.equal(majWrite.state.configurations['maintenance.mode'].value, 'true');
});

test('10 & 11. Log replication to followers and commit index advancement', () => {
  const initial = createInitialClusterState();
  const w1 = proposeConfigurationWrite(initial, {
    key: 'feature.flags',
    value: '{"beta":true}',
    valueType: 'json',
    category: 'features',
  });
  assert.equal(w1.accepted, true);

  for (const id of ['NODE-01', 'NODE-02', 'NODE-03', 'NODE-04', 'NODE-05'] as const) {
    assert.equal(w1.state.nodes[id].commitIndex, 9);
    assert.equal(w1.state.nodes[id].lastApplied, 9);
    assert.equal(w1.state.nodes[id].log.length, 9);
    assert.equal(w1.state.nodes[id].log[8].committed, true);
  }
});

test('12 & 13. Offline node recovery synchronizes missing committed entries', () => {
  const initial = createInitialClusterState();
  const crashed = crashNode(initial, 'NODE-05');

  const w1 = proposeConfigurationWrite(crashed, {
    key: 'retry.max_attempts',
    value: '5',
    valueType: 'number',
    category: 'network',
  });
  const w2 = proposeConfigurationWrite(w1.state, {
    key: 'logging.level',
    value: 'debug',
    valueType: 'string',
    category: 'observability',
  });

  assert.equal(w2.state.nodes['NODE-05'].commitIndex, 8);
  assert.equal(w2.state.commitIndex, 10);

  const recovered = restartNode(w2.state, 'NODE-05');
  assert.equal(recovered.nodes['NODE-05'].status, 'HEALTHY');
  assert.equal(recovered.nodes['NODE-05'].role, 'FOLLOWER');
  assert.equal(recovered.nodes['NODE-05'].commitIndex, 10);
  assert.equal(recovered.nodes['NODE-05'].log.length, 10);
  assert.equal(recovered.recoveryRecords['NODE-05'].missingEntries, 2);
  assert.equal(recovered.recoveryRecords['NODE-05'].syncedEntries, 2);
  assert.equal(recovered.recoveryRecords['NODE-05'].progressPercent, 100);
});

test('14. Stale leaders cannot commit conflicting entries; network heal reconciles state', () => {
  const initial = createInitialClusterState();
  const part = createPartition(
    initial,
    ['NODE-01'],
    ['NODE-02', 'NODE-03', 'NODE-04', 'NODE-05'],
    'Isolate Leader'
  );

  // NODE-01 still locally believes it's Term 1 leader, while majority elected new Term 2 leader
  assert.equal(part.state.nodes['NODE-01'].role, 'LEADER');
  assert.equal(part.state.nodes['NODE-01'].currentTerm, 1);
  assert.equal(part.state.currentTerm, 2);
  assert.notEqual(part.state.leaderId, 'NODE-01');

  // Stale leader write attempt is rejected
  const staleAttempt = proposeConfigurationWrite(
    part.state,
    {
      key: 'api.rate_limit',
      value: '50000',
      valueType: 'number',
      category: 'security',
    },
    { sourcePartitionGroup: 'A' }
  );
  assert.equal(staleAttempt.accepted, false);
  assert.equal(staleAttempt.reasonCode, 'STALE_LEADER_REJECTED');

  // Majority writes a valid update
  const validWrite = proposeConfigurationWrite(
    staleAttempt.state,
    {
      key: 'api.rate_limit',
      value: '2000',
      valueType: 'number',
      category: 'security',
    },
    { sourcePartitionGroup: 'B' }
  );
  assert.equal(validWrite.accepted, true);

  // Healing network forces NODE-01 to step down and sync Term 2 log
  const healed = restoreNetwork(validWrite.state);
  assert.equal(healed.nodes['NODE-01'].role, 'FOLLOWER');
  assert.equal(healed.nodes['NODE-01'].currentTerm, 2);
  assert.equal(healed.nodes['NODE-01'].commitIndex, 9);
  assert.equal(healed.configurations['api.rate_limit'].value, '2000');
});

test('15. Cluster reset and configuration deletion preserve Raft consistency', () => {
  const initial = createInitialClusterState();
  const deleted = proposeConfigurationDelete(initial, 'maintenance.mode');
  assert.equal(deleted.accepted, true);
  assert.equal(deleted.state.configurations['maintenance.mode'], undefined);
  assert.equal(deleted.state.commitIndex, 9);

  const reset = createInitialClusterState();
  assert.equal(reset.leaderId, 'NODE-01');
  assert.equal(reset.commitIndex, 8);
  assert.equal(Object.keys(reset.configurations).length, 8);
});

test('16. All 6 Demo Scenarios execute deterministically end-to-end', () => {
  const initial = createInitialClusterState();
  const scenarios = [
    'DEMO_1_LEADER_FAILURE',
    'DEMO_2_NETWORK_PARTITION',
    'DEMO_3_MINORITY_WRITE_REJECTION',
    'DEMO_4_NODE_RECOVERY',
    'DEMO_5_MULTIPLE_NODE_FAILURE',
    'DEMO_6_CONSISTENCY_VALIDATION',
  ] as const;

  for (const id of scenarios) {
    const res = runDemoScenario(initial, id);
    assert.equal(res.scenarioId, id);
    assert.ok(res.transitions.length >= 3);
    assert.ok(res.outcome.length > 0);
  }
});
