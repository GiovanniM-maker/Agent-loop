# Implementation plan

This is the plan the MVP was built against, kept for provenance. It reflects the
order in which the system was assembled and the decisions made along the way.

## Goals

A locally-run application that takes a web-app idea and autonomously produces a
**tested** Next.js project via a Planner → Builder → Reviewer pipeline, with a
deterministic orchestrator, persistence, resume, hard safety/cost limits, a
dashboard, and both a mock and a real (Claude Agent SDK) provider.

## Build order

1. **Scaffold** — Next.js App Router + TypeScript (strict), Tailwind, ESLint,
   Vitest, Playwright, Drizzle/SQLite config, `.env.example`, `.gitignore`.
2. **Domain** — Zod schemas for Planner/Builder/Reviewer/test I/O; the state
   machine and its transition table; project/limits/create-input types.
3. **Safety libraries** — path containment, permission evaluator, limits, error
   fingerprinting, secret redaction (each unit-tested first).
4. **Persistence** — Drizzle schema, idempotent DDL, connection singleton,
   repository, `db:migrate`.
5. **Runtime services** — event bus + logger, central pricing + `UsageTracker`,
   provider abstraction (mock + Claude SDK), process manager, test runner
   (real/scripted/simulated), preflight + `doctor`, scaffolder, workspace
   artifacts, local deployment provider.
6. **Orchestrator** — the deterministic `advance()`/`run()` loop with limits,
   repair tasks, fingerprint dedup, checkpointing and resume; plus the run
   registry for start/stop/resume.
7. **Dashboard + API** — projects list, new-project form, project page with SSE
   live logs, and the REST/SSE routes.
8. **Tests + docs** — unit tests for every safety module, an offline mock
   integration test that drives create → plan → fail → repair → pass → review →
   complete, a Playwright E2E through the UI, and this documentation set.

## Key decisions

- **Deterministic orchestrator, not an infinite chat.** The state machine owns
  control flow; agents only return validated JSON.
- **Dependency injection** (provider, test runner, usage tracker, clock) so the
  whole pipeline is testable offline and deterministically.
- **Provider isolation.** All Anthropic-specific code lives in one file; the SDK
  is imported dynamically so the mock/test path never touches it.
- **SQLite is the source of truth**; `.app-builder/` is a portable mirror.
- **Fail closed everywhere** — unknown commands require approval, path escapes
  throw, secrets are redacted by default.
- **Mock provider pairs with a simulated test runner** so the offline demo can
  reach `completed` without installing a generated project's dependencies.

## Deferred (post-MVP)

- Cloud deploy providers (Vercel), Supabase/hosted DB integrations, GitHub
  remotes — all behind the existing approval gate.
- Additional project templates beyond Next.js.
- Multi-project concurrency and richer supervised (`awaiting_requirements`)
  flows.
