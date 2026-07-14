# 🛠️ Local App Builder

An application that runs **locally** and turns the description of a web app into
a **tested** Next.js project. You describe an idea; the system produces a
product spec and plan, scaffolds a project, implements it task by task, runs the
test suite, reviews the result, fixes what's broken, and writes a final report —
all driven by a deterministic orchestrator with hard safety and cost limits.

> This is an MVP. It ships with a fully offline **mock** pipeline (no API key
> required) and a real **Claude Agent SDK** provider you can switch on when you
> want live agents.

---

## Quick start

```bash
npm install
cp .env.example .env.local      # defaults are fine for the offline demo
npm run db:migrate
npm run dev                     # open http://localhost:3000
```

Create a project in the dashboard (e.g. _"A local todo list with categories,
due dates and end-to-end tests"_) and watch the pipeline run live. With the
default `mock` provider everything runs offline and deterministically.

To use real agents:

```bash
# .env.local
APP_BUILDER_PROVIDER=claude
ANTHROPIC_API_KEY=sk-ant-...
```

Then run `npm run doctor` to confirm the environment is ready.

---

## What it does

```
idea → preflight → plan → scaffold → implement → test → review → (fix ↺) → complete
```

- **Planner** turns the idea into a product spec, architecture, atomic tasks and
  acceptance criteria (validated JSON).
- **Builder** implements one task at a time, making real file edits inside an
  isolated workspace.
- **Test runner** runs typecheck / lint / test / build and returns structured,
  fingerprinted results.
- **Reviewer** independently verifies the repo against the acceptance criteria
  and only approves when the critical ones pass.
- The **orchestrator** owns the loop, enforces limits, deduplicates repeated
  failures, checkpoints to SQLite, and can be stopped and resumed.

Each generated project lives in its own isolated workspace:

```
workspaces/<project-id>/
├── app/                    # the generated Next.js project
└── .app-builder/           # portable, human-readable mirror of the state
    ├── state.json  product-spec.md  architecture.md  tasks.json
    ├── acceptance-criteria.json  decisions.md  test-results.json
    ├── review-results.json  final-report.md  logs/
```

---

## Safety & cost by design

- **Permission evaluator** (`src/lib/permissions.ts`): allow / deny / require-
  approval for every command and file access. `sudo`, `rm -rf /`, force-push,
  publishing, credential-file access, etc. are always denied; deploys and remote
  mutations require explicit approval.
- **Workspace containment** (`src/lib/paths.ts`): path-traversal is impossible;
  writes outside a project's workspace are denied.
- **Secret redaction** (`src/lib/secrets.ts`): credential values never reach
  logs, the event stream, or the `.app-builder` mirror.
- **Limits** (`src/lib/limits.ts`): iterations, runtime, cost, repeated-failure,
  concurrency and files-per-task caps. Breaching one stops the run gracefully
  and marks the project `blocked` (resumable).

Default limits (per project, editable in the UI):

| Limit | Default |
|---|---|
| Max iterations (test cycles) | 12 |
| Max runtime | 480 min |
| Max estimated cost | $25 |
| Consecutive same-failure | 3 |
| Concurrent agents | 1 |

---

## Commands

| Command | Purpose |
|---|---|
| `npm run dev` | Start the dashboard |
| `npm run db:migrate` | Create/upgrade the SQLite schema |
| `npm run typecheck` | TypeScript strict typecheck |
| `npm run lint` | ESLint |
| `npm run test` | Vitest unit + integration |
| `npm run test:e2e` | Playwright E2E (mock provider) |
| `npm run build` | Production build |
| `npm run doctor` | Environment preflight report |

---

## Documentation

- [`docs/architecture.md`](docs/architecture.md) — components & data flow
- [`docs/state-machine.md`](docs/state-machine.md) — phases & transitions
- [`docs/agent-lifecycle.md`](docs/agent-lifecycle.md) — how a run executes
- [`docs/security-model.md`](docs/security-model.md) — permissions, containment, secrets
- [`docs/adding-project-templates.md`](docs/adding-project-templates.md) — extend beyond Next.js
- [`docs/troubleshooting.md`](docs/troubleshooting.md) — common problems
- [`docs/implementation-plan.md`](docs/implementation-plan.md) — how this MVP was built
- [`docs/final-report.md`](docs/final-report.md) — build summary & status

---

## Configuration

See [`.env.example`](.env.example). Key variables:

| Variable | Default | Meaning |
|---|---|---|
| `APP_BUILDER_PROVIDER` | `mock` | `mock` (offline) or `claude` (live) |
| `APP_BUILDER_DB_PATH` | `./data/app-builder.sqlite` | Builder state DB |
| `APP_BUILDER_WORKSPACES_DIR` | `./workspaces` | Where generated projects live |
| `ANTHROPIC_API_KEY` | — | Required only for the `claude` provider |

---

## License

MIT (see repository).
