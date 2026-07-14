import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import os from "node:os";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { RealTestRunner, ScriptedTestRunner } from "@/lib/test-runner";
import type { TestRunResult } from "@/domain/schemas";

let tmp: string;
beforeAll(() => {
  tmp = mkdtempSync(path.join(os.tmpdir(), "lab-runner-"));
});
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

describe("ScriptedTestRunner", () => {
  it("yields the scripted sequence then repeats the last entry", async () => {
    const a: TestRunResult[] = [{ command: "x", exitCode: 1, passed: false, durationMs: 1, stdoutTail: "", stderrTail: "" }];
    const b: TestRunResult[] = [{ command: "x", exitCode: 0, passed: true, durationMs: 1, stdoutTail: "", stderrTail: "" }];
    const r = new ScriptedTestRunner([a, b]);
    expect((await r.runSuite())[0]!.passed).toBe(false);
    expect((await r.runSuite())[0]!.passed).toBe(true);
    expect((await r.runSuite())[0]!.passed).toBe(true); // repeats last
  });
});

describe("RealTestRunner", () => {
  it("returns a passing placeholder when the project defines no suite scripts", async () => {
    const ws = path.join(tmp, "proj");
    mkdirSync(path.join(ws, "app"), { recursive: true });
    writeFileSync(path.join(ws, "app", "package.json"), JSON.stringify({ name: "x", scripts: {} }));
    const results = await new RealTestRunner().runSuite({ projectId: "p", workspaceRoot: ws, phase: "testing" });
    expect(results).toHaveLength(1);
    expect(results[0]!.passed).toBe(true);
    expect(results[0]!.command).toContain("no test scripts");
  });
});
