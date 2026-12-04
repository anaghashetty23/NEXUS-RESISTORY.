-- ============================================================================
-- NEXUS REGISTRY — Supabase PostgreSQL Schema
-- Fault-Tolerant Distributed Configuration & Registry Service
--
-- Architectural Notes (Vercel Serverless + PostgreSQL Persistence):
-- Vercel serverless functions are stateless across invocations. To prevent
-- in-memory split-brain or lost state across cold starts, all authoritative
-- cluster state is persisted in PostgreSQL.
--
-- Concurrency Safety:
-- `clusters.state_version` enforces optimistic concurrency control (CAS),
-- and `commit_cluster_state_atomic` acquires a row-level lock (FOR UPDATE)
-- inside a single PostgreSQL transaction so concurrent serverless requests
-- cannot interleave or corrupt Raft terms, commit indexes, or configurations.
-- ============================================================================

create extension if not exists "pgcrypto";

-- 1. Clusters (Authoritative cluster header + optimistic concurrency version)
create table if not exists public.clusters (
  id text primary key default 'default-cluster',
  name text not null default 'NEXUS-PROD-01',
  current_term integer not null default 1,
  leader_id text,
  commit_index integer not null default 0,
  last_applied integer not null default 0,
  quorum_size integer not null default 3,
  state_version bigint not null default 1,
  state_snapshot jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Cluster Nodes (Individual Raft state machines: NODE-01 .. NODE-05)
create table if not exists public.cluster_nodes (
  cluster_id text not null references public.clusters(id) on delete cascade,
  node_id text not null,
  role text not null check (role in ('LEADER', 'FOLLOWER', 'CANDIDATE')),
  status text not null check (status in ('HEALTHY', 'OFFLINE', 'RECOVERING')),
  current_term integer not null default 1,
  voted_for text,
  last_log_index integer not null default 0,
  last_log_term integer not null default 1,
  commit_index integer not null default 0,
  last_applied integer not null default 0,
  last_heartbeat timestamptz not null default now(),
  replication_lag integer not null default 0,
  sync_status text not null default 'IN_SYNC',
  region text not null default 'us-east-1',
  updated_at timestamptz not null default now(),
  primary key (cluster_id, node_id)
);

-- 3. Node Logs (Replicated Raft Write-Ahead Log entries per node)
create table if not exists public.node_logs (
  cluster_id text not null references public.clusters(id) on delete cascade,
  node_id text not null,
  log_index integer not null,
  term integer not null,
  operation text not null check (operation in ('SET', 'DELETE', 'NOOP')),
  config_key text not null,
  config_value text,
  value_type text check (value_type in ('string', 'number', 'boolean', 'json')),
  category text,
  committed boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (cluster_id, node_id, log_index)
);

-- 4. Cluster Configurations (Committed state machine Key-Value projection)
create table if not exists public.cluster_configurations (
  cluster_id text not null references public.clusters(id) on delete cascade,
  config_key text not null,
  config_value text not null,
  value_type text not null check (value_type in ('string', 'number', 'boolean', 'json')),
  category text not null default 'general',
  description text default '',
  version integer not null default 1,
  committed_index integer not null,
  updated_by_leader text,
  updated_at timestamptz not null default now(),
  primary key (cluster_id, config_key)
);

-- 5. Configuration History (Immutable audit trail of committed versions)
create table if not exists public.configuration_history (
  id uuid primary key default gen_random_uuid(),
  cluster_id text not null references public.clusters(id) on delete cascade,
  config_key text not null,
  config_value text,
  value_type text not null,
  category text not null,
  operation text not null check (operation in ('CREATE', 'UPDATE', 'DELETE')),
  version integer not null,
  term integer not null,
  log_index integer not null,
  committed_at timestamptz not null default now()
);

create index if not exists idx_config_history_lookup
  on public.configuration_history (cluster_id, config_key, version desc);

-- 6. Cluster Events (Chronological consensus & fault audit timeline)
create table if not exists public.cluster_events (
  id text not null,
  cluster_id text not null references public.clusters(id) on delete cascade,
  event_type text not null,
  node_id text,
  description text not null,
  severity text not null check (severity in ('info', 'success', 'warning', 'error')),
  term integer,
  log_index integer,
  created_at timestamptz not null default now(),
  primary key (cluster_id, id)
);

create index if not exists idx_cluster_events_time
  on public.cluster_events (cluster_id, created_at desc);

-- 7. Network Links (Pairwise link connectivity matrix across the 5-node mesh)
create table if not exists public.network_links (
  cluster_id text not null references public.clusters(id) on delete cascade,
  source_node text not null,
  target_node text not null,
  connected boolean not null default true,
  latency_ms integer not null default 12,
  partitioned boolean not null default false,
  primary key (cluster_id, source_node, target_node)
);

-- 8. Cluster Partitions (Active split-brain simulation topology)
create table if not exists public.cluster_partitions (
  cluster_id text primary key references public.clusters(id) on delete cascade,
  active boolean not null default false,
  label text,
  group_a jsonb not null default '[]'::jsonb,
  group_b jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

-- 9. Cluster Metadata (Recovery progress, metrics history, and engine flags)
create table if not exists public.cluster_metadata (
  cluster_id text primary key references public.clusters(id) on delete cascade,
  recovery_progress jsonb not null default '{}'::jsonb,
  telemetry_history jsonb not null default '[]'::jsonb,
  last_write_lifecycle jsonb,
  updated_at timestamptz not null default now()
);

-- ============================================================================
-- Row Level Security (RLS)
-- Backend Vercel serverless functions use SUPABASE_SERVICE_ROLE_KEY, which
-- bypasses RLS safely on the server while blocking direct anonymous writes
-- from any browser client.
-- ============================================================================
alter table public.clusters enable row level security;
alter table public.cluster_nodes enable row level security;
alter table public.node_logs enable row level security;
alter table public.cluster_configurations enable row level security;
alter table public.configuration_history enable row level security;
alter table public.cluster_events enable row level security;
alter table public.network_links enable row level security;
alter table public.cluster_partitions enable row level security;
alter table public.cluster_metadata enable row level security;

-- Deny direct public/anon mutations; allow service_role full access automatically.
drop policy if exists "Read clusters for authenticated" on public.clusters;
create policy "Read clusters for authenticated"
  on public.clusters for select
  to authenticated
  using (true);

-- ============================================================================
-- Atomic Optimistic Concurrency Commit Function
-- Prevents concurrent serverless requests from overwriting Raft state out of order.
-- ============================================================================
create or replace function public.commit_cluster_state_atomic(
  p_cluster_id text,
  p_expected_version bigint,
  p_new_snapshot jsonb,
  p_current_term integer,
  p_leader_id text,
  p_commit_index integer,
  p_last_applied integer
)
returns table (
  success boolean,
  new_version bigint,
  conflict boolean
)
language plpgsql
security definer
as $$
declare
  v_current_version bigint;
begin
  select state_version into v_current_version
  from public.clusters
  where id = p_cluster_id
  for update;

  if not found then
    insert into public.clusters (
      id, current_term, leader_id, commit_index, last_applied, state_version, state_snapshot
    ) values (
      p_cluster_id, p_current_term, p_leader_id, p_commit_index, p_last_applied, 1, p_new_snapshot
    );
    return query select true, 1::bigint, false;
    return;
  end if;

  if p_expected_version is not null and v_current_version <> p_expected_version then
    return query select false, v_current_version, true;
    return;
  end if;

  update public.clusters
  set
    current_term = p_current_term,
    leader_id = p_leader_id,
    commit_index = p_commit_index,
    last_applied = p_last_applied,
    state_version = v_current_version + 1,
    state_snapshot = p_new_snapshot,
    updated_at = now()
  where id = p_cluster_id;

  return query select true, (v_current_version + 1)::bigint, false;
end;
$$;
