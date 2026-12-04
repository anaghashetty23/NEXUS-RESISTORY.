# NEXUS REGISTRY

**Distributed Intelligence. Zero Conflicts.**

[![TypeScript](https://img.shields.io/badge/TypeScript-Strict-blue.svg)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-19-61dafb.svg)](https://react.dev/)
[![Vercel](https://img.shields.io/badge/Deployment-Vercel%20Serverless-000000.svg)](https://vercel.com/)
[![Supabase](https://img.shields.io/badge/Database-Supabase%20PostgreSQL-3ecf8e.svg)](https://supabase.com/)
[![Gemini](https://img.shields.io/badge/AI-Google%20GenAI%20SDK-4285f4.svg)](https://ai.google.dev/)

---

## 1. Project Overview

**NEXUS REGISTRY** is a fault-tolerant distributed configuration and service-discovery registry engineered around a deterministic **Raft consensus engine**. It demonstrates how a 5-node cluster maintains strong linearizable consistency across configuration mutations (`CREATE`, `UPDATE`, `DELETE`), leader crashes, cascading node failures, network partitions, and node recovery—without split-brain divergence.

> **Architectural Transparency Note:** NEXUS REGISTRY implements a **deterministic logical-node cluster simulator backed by a real Raft consensus engine** and transactional persistence. The five nodes (`NODE-01` through `NODE-05`) are modeled as independent Raft state machines coordinated within Vercel serverless invocations and persisted in PostgreSQL (or `localStorage` in Local Demo Mode), rather than five independent physical OS server processes communicating over raw TCP sockets.

---

## 2. Problem Statement & Motivation

### Problem Statement 01: Fault-Tolerant Distributed Configuration & Registry Service

Modern distributed microservices depend on a central configuration and service registry for feature flags, database pool ceilings, rate limits, and routing thresholds. When a single-node configuration store crashes or when a naive multi-node store suffers a network partition:

1. **Single Point of Failure (SPOF):** A crashed registry node halts all downstream configuration updates and service discovery lookups.
2. **Split-Brain Corruption:** If a partitioned cluster allows two sub-groups to elect separate leaders and accept writes independently, clients receive conflicting configurations that corrupt production state.
3. **Silent Stale Reads & Lost Writes:** Nodes returning from downtime may serve outdated configuration values or overwrite newer committed state if log reconciliation is missing.

### Why This Solution Is Needed & Proposed Approach

NEXUS REGISTRY solves these challenges by prioritizing **Consistency and Partition Tolerance (CP in the CAP Theorem)** through the Raft consensus algorithm:

- **Majority Quorum Enforcement:** Every election and configuration commit requires acknowledgement from a strict majority ($\lfloor 5/2 \rfloor + 1 = 3$ of $5$ nodes).
- **Automated Leader Failover:** When an active leader crashes or becomes isolated in a minority partition, the surviving majority automatically increments the election term and elects a new leader.
- **Deterministic Log Synchronization:** Restarted nodes discover the current leader and term, truncate any conflicting uncommitted tail, and replay missing committed log entries in index order.
- **Serverless-Native Persistence:** Cluster state transitions execute inside atomic database transactions with optimistic concurrency control, enabling deployment on stateless Vercel Serverless Functions.

---

## 3. Key Features

- **5-Node Deterministic Raft Engine:** Full implementation of `LEADER`, `FOLLOWER`, and `CANDIDATE` roles, monotonic terms, `RequestVote` log-freshness checks, at-most-one-vote-per-term enforcement, `AppendEntries` replication, and commit/apply index tracking.
- **Interactive Cluster Topology:** Live topology visualization on the Overview dashboard plus a dedicated interactive **React Flow** canvas showing leader-centric replication streams, disconnected links, and per-node WAL inspection.
- **Transactional Configuration Registry:** Key-value CRUD supporting `string`, `number`, `boolean`, and `json` types, category filters, search, immutable version history with diffs, and a live 7-step Raft write lifecycle view.
- **Replication Monitor & Node Recovery:** Real-time replication lag matrix, commit-index charts, and deterministic catch-up synchronization metrics for restarted nodes.
- **Fault Injection Lab & 6 Demo Scenarios:** Crash current leader, crash selected follower, crash multiple nodes, trigger elections, restore all nodes, and execute 6 one-click judge demonstrations with transition traces.
- **Network Partition Simulator:** Split the 5 nodes into custom or preset groups (`3 vs 2`, `2 vs 3`, or `Isolate Leader`) and test live writes against both sides to witness split-brain prevention in real time.
- **Chronological Event Timeline:** Filterable audit log capturing every election, vote, heartbeat, partition, rejection, and recovery event.
- **Nexus AI Copilot:** Server-side Google GenAI (`gemini-4-hydrogen`) cluster assistant grounded in live telemetry, complete with automatic deterministic diagnostic fallback when API credentials are absent or upstream is unavailable.
- **Dual Persistence Modes:** Shared **Supabase PostgreSQL** (with optimistic concurrency row locking) for production deployments, plus **Local Demo Mode** (`localStorage` + server validation) when database environment variables are unconfigured.

---

## 4. Application Modules

| Module | Route / View | Responsibility |
| :--- | :--- | :--- |
| **Overview Dashboard** | Overview | 8 real-time KPI cards, live 5-node mesh preview, Recharts health & availability charts, system status explanation, recent events, and quick scenario launcher. |
| **Cluster Topology** | Cluster Topology | Interactive React Flow graph centering the active leader, color-coded replication/partition edges, and detailed node inspector with WAL & crash/restart actions. |
| **Configuration Registry** | Configuration Registry | Searchable, filterable KV store with typed validation, 7-step Raft write lifecycle trace, quorum loss blocking banners, and version history comparison. |
| **Replication Monitor** | Replication Monitor | Per-node `lastLogIndex`, `commitIndex`, `lastApplied`, replication lag, progress bars, Recharts commit index comparison, and Node Recovery catch-up tracker. |
| **Fault Injection Lab** | Fault Injection Lab | Interactive node failure controls (with confirmation dialogs), live consensus event stream, and 6 end-to-end automated demo scenarios. |
| **Network Partition Simulator** | Network Partition Simulator | Custom & preset partition builder, side-by-side partition quorum evaluators, live Group A / Group B write probes, CAP explanation, and network healing. |
| **Event Timeline** | Event Timeline | Searchable, severity- and type-filterable audit timeline across terms and log indexes. |
| **Nexus AI Copilot** | Nexus AI Copilot | Grounded natural-language diagnostics powered by server-side `@google/genai` with deterministic fallback diagnostics. |
| **Settings** | Settings | Dark/Light theme toggle, HTTP polling frequency control, persistence mode diagnostics, JSON snapshot export, and cluster reset. |

---

## 5. System Architecture & Raft Consensus Design

### Serverless & Persistent State Architecture

```
Browser SPA (React + Vite + Polling)
        │
        │  HTTPS JSON (/api/*)
        ▼
Vercel Serverless API (/api/index.ts -> src/server/apiRouter.ts)
        │
        ├──► Raft Consensus Engine (src/core/raftEngine.ts)
        │       └── Pure deterministic state transitions & quorum checks
        │
        ├──► Persistence Layer (src/server/supabaseStore.ts)
        │       ├── Production: Supabase PostgreSQL (FOR UPDATE + state_version CAS)
        │       └── Local Demo: Validated client snapshot + browser localStorage
        │
        └──► AI Intelligence (src/server/aiCopilot.ts)
                ├── Google GenAI SDK (gemini-4-hydrogen, server-side GEMINI_API_KEY)
                └── Deterministic Cluster Diagnostic Engine (automatic fallback)
```

### Raft Consensus Workflows

1. **Leader Election:**
   - When a leader crashes or a follower times out, an eligible node increments `currentTerm`, transitions to `CANDIDATE`, and votes for itself.
   - It sends `RequestVote` to reachable peers. Each peer votes **at most once per term** (`votedInTerm`) and rejects candidates whose log is older (`lastLogTerm < voterTerm` or equal term with smaller `lastLogIndex`).
   - If the candidate collects $\ge 3$ votes, it becomes `LEADER`, steps down stale leaders, and sends initial `AppendEntries` heartbeats. Otherwise, no leader is elected (`QUORUM LOST`).

2. **Log Replication (7-Step Write Lifecycle):**
   1. **Request received** at API endpoint.
   2. **Leader validation** verifies active leader, current term, and $\ge 3$ reachable nodes.
   3. **Log entry appended** as uncommitted entry `#N` on leader WAL.
   4. **Replication initiated** via `AppendEntries` to reachable followers.
   5. **Majority acknowledgement** confirms $\ge 3$ nodes persisted entry `#N`.
   6. **Entry committed** (`commitIndex` advances to `#N`).
   7. **Configuration applied** to state machine and immutable `configurationHistory`.

3. **Network Partition Handling & Split-Brain Prevention:**
   - Splitting the 5 nodes (e.g., `[NODE-01, NODE-02]` vs `[NODE-03, NODE-04, NODE-05]`) isolates the old leader in a 2-node minority.
   - The 3-node majority elects a new leader in `Term T+1` and continues committing writes.
   - Writes sent to the 2-node minority or stale leader are rejected with `SPLIT-BRAIN PREVENTED — MINORITY PARTITION WRITE REJECTED`.
   - On `Restore Network`, the higher-term leader forces the stale leader to step down to `FOLLOWER` and replicates missing entries cleanly.

4. **Node Recovery & Log Synchronization:**
   - Restarting an `OFFLINE` node sets it to `RECOVERING`, locates the legitimate leader, computes `missingEntries = leader.commitIndex - node.commitIndex`, truncates any uncommitted conflicting suffix, applies missing committed entries in order, and restores `FOLLOWER` (`HEALTHY`).

---

## 6. Technology Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 19, TypeScript, Vite 8, Tailwind CSS v4, Lucide React, React Flow (`@xyflow/react`), Recharts |
| **Backend / Serverless** | Vercel Serverless Functions (`api/index.ts`), Node.js / TypeScript, Express (local dev bridge in `server.ts`) |
| **Database** | Supabase PostgreSQL (`@supabase/supabase-js`) with PL/pgSQL atomic CAS RPC & RLS |
| **AI Service** | Google GenAI SDK (`@google/genai`, `gemini-4-hydrogen`) + deterministic fallback |
| **Testing** | Node.js built-in test runner (`node:test` + `tsx --test`) |

---

## 7. Project Folder Structure

```text
nexus-registry/
├── api/
│   └── index.ts                    # Vercel Serverless Function entry (/api/*)
├── supabase/
│   └── schema.sql                  # Complete PostgreSQL schema, RLS & atomic RPC
├── src/
│   ├── core/
│   │   ├── types.ts                # Shared Raft, config, partition & API types
│   │   ├── raftEngine.ts           # Deterministic Raft consensus & scenario engine
│   │   └── raftEngine.test.ts      # 12-test unit verification suite
│   ├── server/
│   │   ├── apiRouter.ts            # Framework-agnostic API router & validation
│   │   ├── supabaseStore.ts        # Supabase CAS store + Local Demo fallback
│   │   └── aiCopilot.ts            # Server-side Gemini + deterministic diagnostics
│   ├── services/
│   │   └── clusterApi.ts           # Frontend HTTP client & localStorage sync
│   ├── context/
│   │   └── ClusterContext.tsx      # Shared polling, theme & state actions
│   ├── components/
│   │   ├── Layout.tsx              # Sidebar shell, header, notifications & theme
│   │   ├── MiniTopology.tsx        # Overview 5-node live topology graphic
│   │   └── ConfirmDialog.tsx       # Accessible destructive action confirmation
│   ├── pages/
│   │   ├── OverviewPage.tsx
│   │   ├── TopologyPage.tsx
│   │   ├── ConfigRegistryPage.tsx
│   │   ├── ReplicationMonitorPage.tsx
│   │   ├── FaultLabPage.tsx
│   │   ├── PartitionSimulatorPage.tsx
│   │   ├── EventTimelinePage.tsx
│   │   ├── AiCopilotPage.tsx
│   │   └── SettingsPage.tsx
│   ├── App.tsx
│   ├── main.tsx
│   └── index.css
├── server.ts                       # Local Express + Vite dev/preview server
├── vercel.json                     # Vercel routing & build configuration
├── .env.example                    # Server-side environment variable template
└── package.json
```

---

## 8. Database Schema Overview

Defined in `/supabase/schema.sql`:

- `clusters` — Authoritative cluster header, `state_version` (CAS), and JSONB `state_snapshot`.
- `cluster_nodes` — Per-node role, status, term, `voted_for`, `commit_index`, `last_applied`, and `replication_lag`.
- `node_logs` — Replicated Write-Ahead Log entries per node.
- `cluster_configurations` — Committed key-value configuration projection.
- `configuration_history` — Immutable version audit trail (`CREATE`, `UPDATE`, `DELETE`).
- `cluster_events` — Chronological Raft consensus & fault timeline.
- `network_links` — Pairwise 5-node link connectivity and partition status.
- `cluster_partitions` — Active split-brain simulation group memberships.
- `cluster_metadata` — Recovery catch-up records, telemetry history, and latest write lifecycle.
- `commit_cluster_state_atomic(...)` — Transactional PL/pgSQL function acquiring a `FOR UPDATE` row lock to prevent concurrent serverless write races.

---

## 9. Installation, Configuration & Local Development

### Prerequisites
- Node.js `v20+` (tested on `v22.23.5`)
- npm

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Environment Variables
Copy `.env.example` to `.env` (never commit `.env`):
```bash
cp .env.example .env
```

| Variable | Required | Scope | Purpose |
| :--- | :--- | :--- | :--- |
| `GEMINI_API_KEY` | Optional (falls back cleanly) | Server-only | Enables live Gemini AI analysis in Nexus AI Copilot |
| `SUPABASE_URL` | Optional (Local Demo Mode if omitted) | Server-only | Supabase project URL for shared PostgreSQL persistence |
| `SUPABASE_SERVICE_ROLE_KEY` | Optional (Local Demo Mode if omitted) | Server-only | Server-side Supabase service credential (bypasses RLS safely) |
| `SUPABASE_ANON_KEY` | Optional | Public/Server | Optional Supabase anon key |
| `APP_URL` | Optional | Server | Public URL of deployed application |

### 3. Supabase Database Setup (Production Persistence)
1. Create a Supabase project at [supabase.com](https://supabase.com).
2. Open the **SQL Editor** in your Supabase dashboard.
3. Paste and run the entire contents of `supabase/schema.sql`.
4. Add `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` to your `.env` (locally) or Vercel Project Environment Variables (production).

### 4. Run Locally
```bash
npm run dev
```
Open `http://localhost:3000`. If Supabase environment variables are not set, the app automatically boots in **Local Demo Mode** using browser `localStorage` persistence while still executing all consensus logic on the server.

---

## 10. Running Tests & Building

### Unit Tests (Consensus Engine)
```bash
npm test
```
Runs `tsx --test src/core/raftEngine.test.ts`, verifying initial election, majority quorum, single-vote-per-term, leader crash failover, election failure without quorum, majority/minority partition writes, log replication, node recovery catch-up, stale leader rejection, cluster reset, and all 6 demo scenarios.

### Typecheck & Production Build
```bash
npm run lint
npm run build
```

---

## 11. Vercel Deployment Instructions

1. Push the repository to GitHub/GitLab/Bitbucket.
2. Import the project in **Vercel** (`Framework Preset: Vite`).
3. Confirm Build Command (`npm run build`) and Output Directory (`dist`)—automatically configured via `vercel.json`.
4. Configure **Environment Variables** in Vercel Project Settings:
   - `GEMINI_API_KEY`
   - `SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY`
5. Deploy. All `/api/*` requests route automatically to `/api/index.ts` (Vercel Serverless Function), and client routes fall back cleanly to `/index.html`.

---

## 12. Hackathon Demo Walkthrough (Judge Guide)

Navigate to **Fault Injection Lab** (or use **Quick Scenarios** on **Overview**):

1. **Demo 1 — Leader Failure:** Crashes `NODE-01`, triggers automatic Term 2 election, crowns a new leader, and commits a post-failover write.
2. **Demo 2 — Network Partition (3 vs 2):** Isolates `NODE-01` & `NODE-02`, lets the 3-node majority elect a higher-term leader, and commits writes safely.
3. **Demo 3 — Minority Write Rejection:** Attempts a write from the 2-node minority partition and displays `SPLIT-BRAIN PREVENTED — MINORITY PARTITION WRITE REJECTED`.
4. **Demo 4 — Node Recovery:** Crashes `NODE-04`, commits 2 writes on the healthy majority, restarts `NODE-04`, and verifies exact missing-entry synchronization in **Replication Monitor**.
5. **Demo 5 — Multiple Node Failure:** Crashes 3 nodes simultaneously, triggers `QUORUM LOST — WRITE OPERATIONS BLOCKED`, and confirms uncommitted writes cannot mutate state.
6. **Demo 6 — Consistency Validation:** Proves conflicting writes cannot commit across partitions and all 5 nodes converge identically upon `Restore Network`.

---

## 13. Security Considerations

- `GEMINI_API_KEY` and `SUPABASE_SERVICE_ROLE_KEY` are strictly server-side (`process.env`) and never bundled into Vite client assets.
- All configuration inputs, node IDs, and partition memberships are validated on the server before invoking Raft transitions.
- Leader legitimacy and majority quorum are always recalculated server-side—client payloads are never trusted for consensus authorization.
- Supabase Row Level Security (RLS) is enabled on all 9 tables, blocking direct unauthenticated browser mutations.

---

## 14. Limitations & Future Enhancements

### Current Architectural Scope
- Logical 5-node state machines run inside serverless request handlers rather than independent OS daemon processes over gRPC/TCP.
- Dashboard updates rely on configurable HTTP polling (`2s–8s`) for full Vercel serverless compatibility rather than persistent WebSockets.

### Future Enhancements
- Multi-region Raft groups with dynamic cluster membership changes (`AddServer` / `RemoveServer`).
- Log compaction and Raft snapshotting (`InstallSnapshot` RPC) for large configuration histories.
- Client watch/long-poll API for microservice SDKs subscribing to configuration key changes.

---

## 15. Contributors

| Name | Role | Contact / GitHub |
| :--- | :--- | :--- |
| `[Team Member 1]` | Distributed Systems & Consensus Engine | `[@github-handle]` |
| `[Team Member 2]` | Frontend Architecture & Visualization | `[@github-handle]` |
| `[Team Member 3]` | Backend Serverless, Supabase & AI Copilot | `[@github-handle]` |
