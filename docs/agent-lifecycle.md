# Agent lifecycle

Agents are **separate, single-purpose sessions**. They never converse freely
with each other: each reads a defined input and returns a schema-validated JSON
output. The orchestrator carries state between them.

## Roles

### Planner (`runPlanner`)
- Input: project name, description, optional preferred stack, integrations,
  deploy authorization.
- Output: `PlannerOutput` — spec, users, functional/non-functional requirements,
  out-of-scope, risks, integrations, env vars, architecture, **atomic ordered
  tasks**, acceptance criteria.
- No file/tool access (pure reasoning). Tasks are persisted; plan artifacts are
  mirrored to `.app-builder/`.

### Builder (`runBuilder`)
- Input: workspace root, the spec, **one** task (plus repair context on retries).
- Behavior: inspects the repo, makes real edits **inside the workspace**, runs
  checks. Cannot touch files outside the workspace or use undeclared credentials
  (enforced by `canUseTool` → permission evaluator).
- Output: `BuilderOutput` — status, summary, filesChanged, commandsExecuted,
  testsExecuted, remainingIssues, decisions.

### Reviewer (`runReviewer`)
- Input: workspace root, spec, acceptance criteria, latest test results, builder
  summaries.
- Behavior: **does not trust the builder** — verifies the real repository, reads
  results, finds missing features / placeholders / fake data.
- Output: `ReviewerOutput` — approved, score, critical/major/minor issues,
  per-criterion results, recommended next action. Approves only when critical
  criteria pass.

## One run, step by step

```
preflight   → runPreflight()                         (no agent)
planning    → provider.runPlanner()   → tasks, plan artifacts
scaffolding → scaffoldWorkspace()                    (no agent)
implementing→ provider.runBuilder(task)  ← loops over pending tasks
testing     → testRunner.runSuite()   → structured, fingerprinted results
fixing      → create repair task from the first failure
reviewing   → provider.runReviewer()  → approve or emit repair tasks
completed   → write final-report.md
```

## Usage & cost

After every agent run the provider reports token/cost usage. `recordUsageAndCost`
persists it via the `UsageTracker` and updates the project's estimated cost. When
the live provider reports an exact `total_cost_usd`, that value is used and
marked non-estimated; otherwise the central pricing table estimates it.

## Repair loop & failure dedup

Failing suites become repair tasks. Identical consecutive failures are detected
by `fingerprint()` (timestamps, paths, line numbers, addresses normalized out).
After `maxConsecutiveSameFailure` identical failures the run stops (`blocked`)
instead of looping forever.

## Cancellation & limits

Each run has an `AbortController`. Stopping aborts in-flight work; the
orchestrator transitions to `cancelled`. Before every step `checkLimits`
enforces iteration/runtime/cost/failure/concurrency caps; a breach transitions
to `blocked` with the reason recorded.
