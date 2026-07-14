/**
 * Deterministic project state machine.
 *
 * The orchestrator — never the language model — decides transitions. Every
 * transition is validated against the adjacency table below; illegal jumps
 * (e.g. `created` straight to `completed`) throw.
 */

export const PROJECT_PHASES = [
  "created",
  "preflight",
  "planning",
  "awaiting_requirements",
  "scaffolding",
  "implementing",
  "testing",
  "reviewing",
  "fixing",
  "completed",
  "blocked",
  "cancelled",
  "failed",
] as const;

export type ProjectPhase = (typeof PROJECT_PHASES)[number];

/** Terminal phases: the loop stops here and will not auto-advance. */
export const TERMINAL_PHASES: ReadonlySet<ProjectPhase> = new Set<ProjectPhase>([
  "completed",
  "cancelled",
  "failed",
]);

/**
 * Allowed forward transitions. `blocked` is deliberately reachable from every
 * active phase (a limit breach or unrecoverable error can happen any time),
 * and `cancelled` from every non-terminal phase (the user can always stop).
 */
const BASE_TRANSITIONS: Record<ProjectPhase, ProjectPhase[]> = {
  created: ["preflight", "cancelled"],
  preflight: ["planning", "blocked", "failed", "cancelled"],
  planning: ["scaffolding", "awaiting_requirements", "blocked", "failed", "cancelled"],
  awaiting_requirements: ["planning", "scaffolding", "cancelled", "blocked"],
  scaffolding: ["implementing", "blocked", "failed", "cancelled"],
  implementing: ["testing", "implementing", "blocked", "failed", "cancelled"],
  testing: ["reviewing", "fixing", "implementing", "blocked", "failed", "cancelled"],
  reviewing: ["completed", "fixing", "awaiting_requirements", "blocked", "failed", "cancelled"],
  fixing: ["implementing", "testing", "blocked", "failed", "cancelled"],
  // A blocked project can be resumed by the user back into an active phase.
  blocked: ["preflight", "planning", "implementing", "testing", "reviewing", "fixing", "cancelled"],
  completed: [],
  cancelled: [],
  failed: [],
};

export function isTerminalPhase(phase: ProjectPhase): boolean {
  return TERMINAL_PHASES.has(phase);
}

export function allowedTransitions(from: ProjectPhase): readonly ProjectPhase[] {
  return BASE_TRANSITIONS[from];
}

export function canTransition(from: ProjectPhase, to: ProjectPhase): boolean {
  if (from === to) {
    // Self-loops are only meaningful where the table lists them explicitly
    // (e.g. implementing -> implementing to pick up the next task).
    return BASE_TRANSITIONS[from].includes(to);
  }
  return BASE_TRANSITIONS[from].includes(to);
}

export class InvalidTransitionError extends Error {
  constructor(
    public readonly from: ProjectPhase,
    public readonly to: ProjectPhase,
  ) {
    super(
      `Invalid state transition: ${from} -> ${to}. Allowed: ${allowedTransitions(from).join(", ") || "(none — terminal)"}`,
    );
    this.name = "InvalidTransitionError";
  }
}

/** Assert a transition is legal, throwing `InvalidTransitionError` otherwise. */
export function assertTransition(from: ProjectPhase, to: ProjectPhase): void {
  if (!canTransition(from, to)) {
    throw new InvalidTransitionError(from, to);
  }
}
