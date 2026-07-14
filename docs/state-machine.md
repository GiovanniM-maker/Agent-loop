# State machine

The orchestrator — never the model — decides transitions. Every transition is
checked against the table in `src/domain/state-machine.ts`; an illegal jump
throws `InvalidTransitionError`.

## Phases

| Phase | Meaning |
|---|---|
| `created` | Project inserted; nothing run yet. |
| `preflight` | Environment checks. |
| `planning` | Planner agent produces spec + tasks. |
| `awaiting_requirements` | Blocked on missing info (reserved for supervised flows). |
| `scaffolding` | Generate the project template. |
| `implementing` | Build tasks one at a time (self-loops). |
| `testing` | Run the suite (counts as one iteration). |
| `reviewing` | Reviewer verifies against acceptance criteria. |
| `fixing` | Turn failures/issues into repair tasks. |
| `completed` | Terminal — approved & done. |
| `blocked` | Paused: limit breach or repeated failure. Resumable. |
| `cancelled` | Terminal — user stopped it. |
| `failed` | Terminal — unrecoverable error. |

## Allowed transitions (happy path bold)

```
created ──▶ preflight ──▶ planning ──▶ scaffolding ──▶ implementing ──▶ testing
                                                            ▲              │
                                                            │              ├─▶ reviewing ──▶ completed
                                            fixing ◀────────┘◀─────────────┘        │
                                              │                                     │
                                              └─────────────────◀───────────────────┘ (issues → repair)
```

- `implementing → implementing`: pick up the next pending task.
- `testing → fixing`: at least one suite command failed.
- `reviewing → fixing`: reviewer found critical/major issues (converted to tasks).
- **Any active phase → `blocked`** on a limit breach or repeated failure.
- **Any non-terminal phase → `cancelled`** when the user stops the run.
- `blocked → {preflight,planning,implementing,testing,reviewing,fixing}` on resume.

Terminal phases (`completed`, `cancelled`, `failed`) have **no** outgoing
transitions.

## Iteration accounting

`iterationCount` increments once per **test cycle** (entering `testing`). This
is what the `maxIterations` limit bounds, so the count reflects expensive
build/test/review loops rather than every micro-step.

## Persistence

Each transition updates the `projects` row, appends a `project_events` entry
(append-only), and rewrites the workspace `state.json`. Because state lives in
SQLite, a run can be resumed after an app restart without repeating completed
tasks.
