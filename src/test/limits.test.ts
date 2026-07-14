import { describe, expect, it } from "vitest";
import { DEFAULT_LIMITS } from "@/domain/types";
import { checkFilesChanged, checkLimits, type LimitState } from "@/lib/limits";

const base: LimitState = {
  iterationCount: 0,
  estimatedCostUsd: 0,
  startedAtMs: 1000,
  nowMs: 1000,
  consecutiveSameFailures: 0,
  activeAgents: 1,
};

describe("limit enforcement", () => {
  it("passes within limits", () => {
    expect(checkLimits(DEFAULT_LIMITS, base)).toBeNull();
  });

  it("trips on max iterations", () => {
    expect(checkLimits(DEFAULT_LIMITS, { ...base, iterationCount: DEFAULT_LIMITS.maxIterations })?.limit).toBe("maxIterations");
  });

  it("trips on runtime", () => {
    const nowMs = 1000 + DEFAULT_LIMITS.maxRuntimeMinutes * 60_000;
    expect(checkLimits(DEFAULT_LIMITS, { ...base, nowMs })?.limit).toBe("runtime");
  });

  it("trips on cost cap", () => {
    expect(checkLimits(DEFAULT_LIMITS, { ...base, estimatedCostUsd: DEFAULT_LIMITS.maxEstimatedCostUsd })?.limit).toBe("maxEstimatedCostUsd");
  });

  it("trips on repeated same failure", () => {
    expect(checkLimits(DEFAULT_LIMITS, { ...base, consecutiveSameFailures: DEFAULT_LIMITS.maxConsecutiveSameFailure })?.limit).toBe("maxConsecutiveSameFailure");
  });

  it("trips on too many concurrent agents", () => {
    expect(checkLimits(DEFAULT_LIMITS, { ...base, activeAgents: DEFAULT_LIMITS.maxConcurrentAgents + 1 })?.limit).toBe("maxConcurrentAgents");
  });

  it("guards files changed per task", () => {
    expect(checkFilesChanged(DEFAULT_LIMITS, DEFAULT_LIMITS.maxFilesChangedPerTask + 1)?.limit).toBe("maxFilesChangedPerTask");
    expect(checkFilesChanged(DEFAULT_LIMITS, 1)).toBeNull();
  });
});
