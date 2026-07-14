import { describe, expect, it } from "vitest";
import {
  assertTransition,
  canTransition,
  InvalidTransitionError,
  isTerminalPhase,
  PROJECT_PHASES,
} from "@/domain/state-machine";

describe("state machine", () => {
  it("marks terminal phases", () => {
    expect(isTerminalPhase("completed")).toBe(true);
    expect(isTerminalPhase("failed")).toBe(true);
    expect(isTerminalPhase("cancelled")).toBe(true);
    expect(isTerminalPhase("implementing")).toBe(false);
  });

  it("forbids illegal jumps", () => {
    expect(canTransition("created", "completed")).toBe(false);
    expect(() => assertTransition("created", "completed")).toThrow(InvalidTransitionError);
  });

  it("allows the happy path", () => {
    const happy: [string, string][] = [
      ["created", "preflight"],
      ["preflight", "planning"],
      ["planning", "scaffolding"],
      ["scaffolding", "implementing"],
      ["implementing", "testing"],
      ["testing", "reviewing"],
      ["reviewing", "completed"],
    ];
    for (const [from, to] of happy) {
      expect(canTransition(from as never, to as never)).toBe(true);
    }
  });

  it("allows self-loop only where declared", () => {
    expect(canTransition("implementing", "implementing")).toBe(true);
    expect(canTransition("planning", "planning")).toBe(false);
  });

  it("can reach blocked from active phases and resume from blocked", () => {
    expect(canTransition("implementing", "blocked")).toBe(true);
    expect(canTransition("blocked", "implementing")).toBe(true);
  });

  it("has no transitions out of terminal phases", () => {
    for (const p of ["completed", "failed", "cancelled"] as const) {
      for (const other of PROJECT_PHASES) {
        expect(canTransition(p, other)).toBe(false);
      }
    }
  });
});
