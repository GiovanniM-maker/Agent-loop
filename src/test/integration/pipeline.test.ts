import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import os from "node:os";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { TestRunResult } from "@/domain/schemas";

/**
 * End-to-end pipeline test using the deterministic MockAgentProvider and a
 * ScriptedTestRunner. No real API calls, no npm install — this exercises the
 * orchestrator's full state machine:
 *   create -> plan -> dev task -> failing test -> repair -> passing test
 *          -> review approved -> completed
 */

let tmp: string;

beforeAll(() => {
  tmp = mkdtempSync(path.join(os.tmpdir(), "lab-pipeline-"));
  process.env.APP_BUILDER_DB_PATH = path.join(tmp, "db.sqlite");
  process.env.APP_BUILDER_WORKSPACES_DIR = path.join(tmp, "workspaces");
  process.env.APP_BUILDER_PROVIDER = "mock";
});

afterAll(async () => {
  const { closeDb } = await import("@/db/index");
  closeDb();
  rmSync(tmp, { recursive: true, force: true });
});

const fail: TestRunResult[] = [
  { command: "npm run test", exitCode: 1, passed: false, durationMs: 5, stdoutTail: "", stderrTail: "AssertionError: expected 1 to be 2", errorFingerprint: "fixedfp01" },
];
const pass: TestRunResult[] = [
  { command: "npm run test", exitCode: 0, passed: true, durationMs: 5, stdoutTail: "ok", stderrTail: "" },
];

async function harness() {
  const { createProject } = await import("@/lib/projects-service");
  const { run, defaultDeps } = await import("@/lib/orchestrator");
  const { MockAgentProvider } = await import("@/lib/providers/mock");
  const { ScriptedTestRunner } = await import("@/lib/test-runner");
  const { SqliteUsageTracker } = await import("@/lib/cost");
  const repo = await import("@/db/repo");
  return { createProject, run, defaultDeps, MockAgentProvider, ScriptedTestRunner, SqliteUsageTracker, repo };
}

describe("mock pipeline", () => {
  it("drives a project to completion through a failing then passing test", async () => {
    const h = await harness();
    const project = h.createProject({
      name: "Todo App",
      description: "A local todo list with categories, due dates and end-to-end tests.",
      autonomyMode: "autonomous",
      limits: { maxIterations: 12 },
    });
    expect(project.phase).toBe("created");

    const runner = new h.ScriptedTestRunner([fail, pass]);
    const deps = h.defaultDeps(new h.MockAgentProvider(), {
      testRunner: runner,
      usage: new h.SqliteUsageTracker(),
      workspacesRoot: process.env.APP_BUILDER_WORKSPACES_DIR!,
    });

    const finalPhase = await h.run(project.id, deps);
    expect(finalPhase).toBe("completed");

    const finished = h.repo.getProject(project.id)!;
    expect(finished.phase).toBe("completed");
    expect(finished.estimatedCostUsd).toBeGreaterThan(0);
    expect(finished.iterationCount).toBeGreaterThanOrEqual(2); // at least fail + pass cycles

    // All tasks completed (including the injected repair task).
    const tasks = h.repo.listTasks(project.id);
    expect(tasks.length).toBeGreaterThanOrEqual(3);
    expect(tasks.every((t) => t.status === "completed")).toBe(true);
    expect(tasks.some((t) => t.kind === "repair")).toBe(true);

    // Review was approved.
    const review = h.repo.getLatestAgentOutput<{ approved: boolean }>(project.id, "reviewer");
    expect(review?.approved).toBe(true);

    // Final report + plan artifacts written to the portable workspace mirror.
    const reportPath = path.join(finished.workspacePath, ".app-builder", "final-report.md");
    expect(existsSync(reportPath)).toBe(true);
    expect(readFileSync(reportPath, "utf8")).toContain("Final report");
    expect(existsSync(path.join(finished.workspacePath, ".app-builder", "product-spec.md"))).toBe(true);
    expect(existsSync(path.join(finished.workspacePath, "app", "package.json"))).toBe(true);
  });

  it("is idempotent: re-running a completed project does nothing", async () => {
    const h = await harness();
    const project = h.createProject({
      name: "Idempotent",
      description: "Another local app to verify resume idempotency behavior.",
    });
    const deps = h.defaultDeps(new h.MockAgentProvider(), {
      testRunner: new h.ScriptedTestRunner([pass]),
    });
    expect(await h.run(project.id, deps)).toBe("completed");
    const tasksAfterFirst = h.repo.listTasks(project.id).length;
    // Running again should immediately return without adding tasks.
    expect(await h.run(project.id, deps)).toBe("completed");
    expect(h.repo.listTasks(project.id).length).toBe(tasksAfterFirst);
  });

  it("stops looping on a repeated identical failure (consecutive-failure guard)", async () => {
    const h = await harness();
    const project = h.createProject({
      name: "Always Red",
      description: "A project whose tests always fail to verify the loop guard trips.",
      limits: { maxIterations: 50, maxConsecutiveSameFailure: 3 },
    });
    // Always the same failure fingerprint.
    const deps = h.defaultDeps(new h.MockAgentProvider(), {
      testRunner: new h.ScriptedTestRunner([fail]),
    });
    const finalPhase = await h.run(project.id, deps);
    expect(finalPhase).toBe("blocked");
    const p = h.repo.getProject(project.id)!;
    expect(p.lastError).toMatch(/same failure|repeated/i);
    // Well under the iteration cap — the fingerprint guard stopped it first.
    expect(p.iterationCount).toBeLessThan(10);
  });
});
