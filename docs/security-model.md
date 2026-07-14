# Security model

Three independent mechanisms protect the host: **permission evaluation**,
**workspace containment**, and **secret redaction**. Plus **limits** to bound
cost and runaway loops. None of them can be globally disabled.

## 1. Permission evaluator (`src/lib/permissions.ts`)

Every command an agent runs and every file it touches is classified:

- **allow** — safe development commands inside the workspace
  (`npm install/ci/run …`, `npx playwright test`, `git add/commit/diff`, …).
- **deny** — always refused: `sudo`, `rm -rf /` / `~`, fork bombs, `dd`,
  remote pipe-to-shell (`curl … | sh`), `git push --force`, `npm publish`,
  reads of `.ssh`/`.aws`/`/etc/passwd`, `shutdown`, sending email, etc.
- **approval** — gated on explicit human approval: public deploy, remote repo
  mutation (`git push`, adding remotes), creating cloud DBs, destructive
  migrations, cloud account/resource creation.

The evaluator **fails closed**: an unrecognized command defaults to `approval`,
never `allow`. There is deliberately no "bypass all permissions" mode. In the
live provider these decisions are wired into the SDK's `canUseTool` callback, so
the model physically cannot run a denied command.

## 2. Workspace containment (`src/lib/paths.ts`)

Each project gets an isolated `workspaces/<project-id>/` directory. Every file
path is resolved with `path.resolve` and checked with `isWithin`/`safeResolve`:

- Relative and absolute paths are both re-based and verified against the root.
- `../` traversal, absolute escapes and prefix tricks all throw
  `PathTraversalError`.
- Writes outside the workspace are denied; benign reads outside require
  approval; sensitive-path reads are denied.
- Project ids used to build paths are validated against `^[A-Za-z0-9_-]+$`.

## 3. Secret redaction (`src/lib/secrets.ts`)

Nothing user-facing prints raw secrets:

- Exact values of known sensitive env vars (`ANTHROPIC_API_KEY`, `DATABASE_URL`,
  cloud tokens, …) are stripped by value.
- Structural patterns (API keys, bearer tokens, `*_SECRET=…`, connection
  strings with inline credentials) are redacted.
- `redactDeep` also blanks secret-named object keys.
- The event bus redacts **every** message and payload before persisting or
  streaming; process output is redacted line-by-line.

Preflight reports the *presence* of credentials, never their values (covered by
a test that asserts no leak).

## 4. Limits (`src/lib/limits.ts`)

Per-project caps: iterations, runtime, estimated cost, consecutive identical
failures, concurrent agents, files changed per task. A breach stops the run
gracefully, kills child processes, marks the project `blocked`, records the
reason, and allows manual resume.

## Threat model notes

- The generated code is still untrusted; the suite runs it, so run the builder
  in an environment you're comfortable executing generated Node in (a container
  is recommended for the live provider).
- The MVP never performs public deploys or paid-service actions without
  approval, and never modifies infrastructure outside the workspace.
