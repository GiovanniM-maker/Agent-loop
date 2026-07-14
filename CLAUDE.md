# CLAUDE.md — working agreement for this repository

This file orients any AI agent (or human) working on **Local App Builder**.

## What this project is

An application that runs locally and turns a web-app idea into a **tested**
Next.js project by driving a deterministic Planner → Builder → Reviewer
pipeline. The orchestrator — not the language model — owns the control flow.

## Architecture (one paragraph)

A Next.js App-Router dashboard (`src/app`) talks to API routes that call a
service layer (`src/lib/projects-service.ts`) and a **run registry**
(`src/lib/runner.ts`). The registry launches the **orchestrator**
(`src/lib/orchestrator.ts`), a deterministic state machine
(`src/domain/state-machine.ts`) that persists every step to SQLite
(`src/db`). Agents are reached only through the `CodingAgentProvider`
abstraction (`src/lib/providers`), which has a `mock` implementation and a real
`ClaudeAgentSdkProvider`. See `docs/architecture.md`.

## Non-negotiable security constraints

- **Never** widen the permission model or add a "bypass all checks" mode. All
  commands/file access go through `src/lib/permissions.ts`.
- **Never** let a path escape its workspace. Use `safeResolve`/`isWithin` from
  `src/lib/paths.ts` for every file operation on generated projects.
- **Never** log secret values. Everything user-facing goes through
  `redact`/`redactDeep` (`src/lib/secrets.ts`). Do not add code that prints
  `process.env` or credential values.
- **Never** commit `.env`, API keys, or the `data/`/`workspaces/` directories.

## Standard commands

```bash
npm install
npm run db:migrate     # create/upgrade the SQLite schema (idempotent)
npm run dev            # dashboard at http://localhost:3000
npm run typecheck
npm run lint
npm run test           # vitest unit + integration
npm run test:e2e       # playwright (needs a build; uses the mock provider)
npm run build
npm run doctor         # environment preflight
```

## Definition of done (for any change)

`typecheck`, `lint`, `test`, and `build` all pass. If you touch the pipeline,
the mock integration test (`src/test/integration/pipeline.test.ts`) must still
drive a project to `completed`. If you touch the UI, the Playwright E2E must
pass.

## Files that must not be casually changed

- `src/domain/state-machine.ts` — transition table is a safety boundary.
- `src/lib/permissions.ts` — security policy; changes need new tests.
- `src/lib/paths.ts` / `src/lib/secrets.ts` — containment & redaction.

## Code conventions

- TypeScript strict mode; no `any` in new domain code (warn-level elsewhere).
- Zod schemas in `src/domain/schemas.ts` are the single source of truth for
  agent I/O; infer types from them, never hand-write parallel interfaces.
- Prefer injecting dependencies (provider, test runner, usage tracker, clock)
  so logic stays unit-testable — see `OrchestratorDeps`.

## How to test the pipeline without spending money

Keep `APP_BUILDER_PROVIDER=mock`. The mock provider + `SimulatedTestRunner`
run the entire state machine offline and deterministically.
