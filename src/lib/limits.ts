import type { Limits } from "@/domain/types";

/**
 * Limit enforcement.
 *
 * The orchestrator calls `checkLimits` before every iteration. If any limit is
 * breached it returns a `LimitBreach` describing which one; the orchestrator
 * then shuts down gracefully and marks the project `blocked`.
 */

export interface LimitState {
  iterationCount: number;
  estimatedCostUsd: number;
  startedAtMs: number;
  nowMs: number;
  consecutiveSameFailures: number;
  activeAgents: number;
}

export interface LimitBreach {
  limit: keyof Limits | "runtime";
  message: string;
}

export function checkLimits(limits: Limits, state: LimitState): LimitBreach | null {
  if (state.iterationCount >= limits.maxIterations) {
    return {
      limit: "maxIterations",
      message: `Reached max iterations (${limits.maxIterations})`,
    };
  }

  const elapsedMinutes = (state.nowMs - state.startedAtMs) / 60_000;
  if (elapsedMinutes >= limits.maxRuntimeMinutes) {
    return {
      limit: "runtime",
      message: `Exceeded max runtime (${limits.maxRuntimeMinutes} min)`,
    };
  }

  if (state.estimatedCostUsd >= limits.maxEstimatedCostUsd) {
    return {
      limit: "maxEstimatedCostUsd",
      message: `Reached estimated cost cap ($${limits.maxEstimatedCostUsd.toFixed(2)})`,
    };
  }

  if (state.consecutiveSameFailures >= limits.maxConsecutiveSameFailure) {
    return {
      limit: "maxConsecutiveSameFailure",
      message: `Same failure repeated ${state.consecutiveSameFailures} times; refusing to loop`,
    };
  }

  if (state.activeAgents > limits.maxConcurrentAgents) {
    return {
      limit: "maxConcurrentAgents",
      message: `Too many concurrent agents (${state.activeAgents} > ${limits.maxConcurrentAgents})`,
    };
  }

  return null;
}

/** Guard used at task boundaries: too many files changed in one task. */
export function checkFilesChanged(limits: Limits, filesChanged: number): LimitBreach | null {
  if (filesChanged > limits.maxFilesChangedPerTask) {
    return {
      limit: "maxFilesChangedPerTask",
      message: `Task changed ${filesChanged} files (> ${limits.maxFilesChangedPerTask})`,
    };
  }
  return null;
}
