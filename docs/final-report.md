# Final report — Local App Builder (MVP)

## What was built

A locally-run application that turns a web-app idea into a **tested** Next.js
project through a deterministic Planner → Builder → Reviewer pipeline, with
persistence, resume, hard safety/cost limits, a live dashboard, and both an
offline **mock** provider and a real **Claude Agent SDK** provider.

The system is a real, runnable MVP — not a mockup. The entire pipeline executes
end-to-end offline via the mock provider, and the same orchestrator drives the
real provider when an API key is supplied.

## Repository structure

```
src/
  app/                     Next.js dashboard + API routes (SSE live logs)
  components/              PhaseBadge
  domain/                  schemas.ts · state-machine.ts · types.ts
  db/                      schema.ts · ddl.ts · index.ts · repo.ts · migrate.ts
  lib/
    paths · permissions · secrets · fingerprint · limits   (safety)
    bus · cost · process-manager · test-runner · workspace  (runtime)
    scaffold · deploy · preflight/*                         (services)
    providers/  types · mock · claude-sdk · index           (agents)
    orchestrator.ts · runner.ts · projects-service.ts       (control)
  test/                    unit tests + integration/pipeline.test.ts
tests-e2e/                 builder.spec.ts (Playwright)
docs/                      architecture, state-machine, agent-lifecycle,
                           security-model, adding-project-templates,
                           troubleshooting, implementation-plan, final-report
CLAUDE.md · README.md · .env.example
```

## Commands

```bash
npm install
npm run db:migrate
npm run dev            # dashboard on http://localhost:3000
npm run typecheck
npm run lint
npm run test           # unit + integration (offline)
npm run test:e2e       # Playwright, mock provider
npm run build
npm run doctor         # environment preflight
```

## Tests executed & results

| Gate | Result |
|---|---|
| `npm run doctor` (mock) | ready — all checks OK |
| `npm run typecheck` | pass |
| `npm run lint` | pass (0 problems) |
| `npm run test` | **52 passed** across 11 files |
| `npm run test:e2e` | 1 passed (create → completed through the UI) |
| `npm run build` | compiled successfully |

The integration test drives the full narrative — **create → plan → dev task →
failing test → repair task → passing test → review approved → completed** — plus
idempotent resume and the consecutive-failure guard (→ `blocked`).

## Completed capabilities

- Deterministic state machine with validated transitions (no `created → completed`).
- Planner/Builder/Reviewer agents behind a provider abstraction (mock + Claude SDK).
- Isolated per-project workspaces with a portable `.app-builder/` mirror.
- Central permission evaluator (allow/deny/approval, fails closed).
- Path-traversal containment and secret redaction (unit-tested).
- Limits: iterations, runtime, cost, consecutive-failure, concurrency, files/task.
- Error fingerprinting + repair loop with anti-looping guard.
- SQLite persistence, append-only event log, start/stop/resume.
- Process manager (timeouts, process-group kill), structured test runner.
- Cost tracking with centralized pricing (estimates clearly labeled).
- Dashboard with new-project form, project page, and SSE live logs.
- Local deployment provider (health-checked) + extensible deploy interface.

## Remaining limitations (post-MVP)

- Real (`claude`) end-to-end runs require the generated project to `npm install`
  successfully in its workspace; run the live provider in a container.
- One project template (Next.js). The template interface is ready for more.
- Cloud deploy (Vercel), Supabase/hosted DBs and GitHub remotes are stubbed
  behind the approval gate but not implemented.
- Single concurrent project run; supervised `awaiting_requirements` flow is
  reserved but minimal.

## Credentials required

- Offline/mock: **none**.
- Live agents: `ANTHROPIC_API_KEY` with `APP_BUILDER_PROVIDER=claude`.

## How to run the generated apps

Each finished project prints its path; then:

```bash
cd workspaces/<project-id>/app
npm install
npm run dev
```
