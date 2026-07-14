# Architecture

## Layers

```
┌─────────────────────────────────────────────────────────────┐
│ UI (src/app)                                                 │
│  dashboard · new-project form · project page (SSE live logs) │
└───────────────┬─────────────────────────────────────────────┘
                │ fetch / EventSource
┌───────────────▼─────────────────────────────────────────────┐
│ API routes (src/app/api)                                     │
│  POST/GET /projects · GET /projects/[id] · actions · logs    │
└───────────────┬─────────────────────────────────────────────┘
                │
┌───────────────▼─────────────────────────────────────────────┐
│ Service + run registry (projects-service.ts, runner.ts)      │
│  create project · start/stop/resume · one run per project    │
└───────────────┬─────────────────────────────────────────────┘
                │
┌───────────────▼─────────────────────────────────────────────┐
│ Orchestrator (orchestrator.ts)  ← the deterministic loop     │
│  advance() one phase at a time · limits · fingerprints       │
└───┬───────────┬───────────────┬───────────────┬──────────────┘
    │           │               │               │
┌───▼───┐  ┌────▼─────┐   ┌─────▼──────┐   ┌────▼────────┐
│Provider│ │TestRunner│   │UsageTracker│   │ Workspace/  │
│(agents)│ │(suite)   │   │  (cost)    │   │ Scaffold    │
└───┬───┘  └──────────┘   └────────────┘   └─────────────┘
    │
┌───▼─────────────────────────┐        ┌─────────────────────────┐
│ MockAgentProvider           │        │ ClaudeAgentSdkProvider   │
│ (offline, deterministic)    │        │ (real, isolates the SDK) │
└─────────────────────────────┘        └─────────────────────────┘

State of record: SQLite via Drizzle (src/db) + append-only event log.
```

## Key modules

| Module | Responsibility |
|---|---|
| `src/domain/schemas.ts` | Zod contracts for Planner/Builder/Reviewer/test I/O (source of truth). |
| `src/domain/state-machine.ts` | Phases + validated transition table. |
| `src/domain/types.ts` | Project, limits, autonomy, create-input schemas. |
| `src/db/*` | Drizzle schema, idempotent DDL, connection, repository. |
| `src/lib/paths.ts` | Workspace containment / traversal guard. |
| `src/lib/permissions.ts` | Central allow/deny/approval evaluator. |
| `src/lib/secrets.ts` | Secret redaction (string + deep). |
| `src/lib/fingerprint.ts` | Normalized failure fingerprints. |
| `src/lib/limits.ts` | Limit checks. |
| `src/lib/cost.ts` | Central pricing + `UsageTracker`. |
| `src/lib/process-manager.ts` | Child processes, timeouts, process-group kill. |
| `src/lib/test-runner.ts` | Real / scripted / simulated suite runners. |
| `src/lib/preflight/*` | Environment checks + `doctor` CLI. |
| `src/lib/scaffold.ts` | First template (Next.js) generator. |
| `src/lib/workspace.ts` | `.app-builder/` artifact writers. |
| `src/lib/providers/*` | Provider abstraction + mock + Claude SDK. |
| `src/lib/orchestrator.ts` | The deterministic state loop. |
| `src/lib/runner.ts` | Process-wide run registry (start/stop/resume). |
| `src/lib/deploy.ts` | Deployment abstraction + local provider. |

## Data flow of one run

1. `POST /api/projects` → `createProject` inserts a row and prepares the
   workspace; the run registry starts the orchestrator in the background.
2. The orchestrator calls `advance()` repeatedly. Each phase step reads the
   current `Project` from SQLite, does its work through an injected dependency,
   persists a checkpoint (row update + event), and returns the next phase.
3. Every event is redacted, appended to the event log, and emitted on an
   in-process bus. The `logs` SSE route replays history then streams live.
4. On success the orchestrator writes `final-report.md`; on a limit breach or
   unrecoverable error it transitions to `blocked`/`failed` (both resumable
   from `blocked`).

## Why dependencies are injected

`OrchestratorDeps` carries the provider, test runner, usage tracker and clock.
Tests inject a `MockAgentProvider`, a `ScriptedTestRunner` and a fixed clock to
exercise the entire machine deterministically and offline.
