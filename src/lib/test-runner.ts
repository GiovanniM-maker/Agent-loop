import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import type { TestRunResult } from "@/domain/schemas";
import { fingerprint } from "./fingerprint";
import { runCommand } from "./process-manager";

/**
 * Test runner abstraction.
 *
 * `RealTestRunner` executes actual commands against a generated project.
 * Tests of the builder itself inject a `ScriptedTestRunner` so the pipeline can
 * be exercised deterministically (fail-then-pass) without a heavyweight
 * install/build inside the unit-test process.
 */

export interface TestRunner {
  /** Run the standard suite for a project, returning one result per command. */
  runSuite(input: { projectId: string; workspaceRoot: string; phase: string; signal?: AbortSignal; onLine?: (l: string) => void }): Promise<TestRunResult[]>;
}

// The canonical command sequence, in order of increasing cost.
export const SUITE_COMMANDS = [
  "npm run typecheck",
  "npm run lint",
  "npm run test",
  "npm run build",
] as const;

function tailOf(s: string, lines = 40): string {
  const arr = s.split("\n");
  return arr.slice(Math.max(0, arr.length - lines)).join("\n");
}

/** Which suite commands the generated project actually defines. */
function availableScripts(workspaceRoot: string): Set<string> {
  const pkgPath = path.join(workspaceRoot, "app", "package.json");
  const alt = path.join(workspaceRoot, "package.json");
  const target = existsSync(pkgPath) ? pkgPath : alt;
  try {
    const pkg = JSON.parse(readFileSync(target, "utf8")) as { scripts?: Record<string, string> };
    return new Set(Object.keys(pkg.scripts ?? {}));
  } catch {
    return new Set();
  }
}

export class RealTestRunner implements TestRunner {
  async runSuite(input: {
    projectId: string;
    workspaceRoot: string;
    phase: string;
    signal?: AbortSignal;
    onLine?: (l: string) => void;
  }): Promise<TestRunResult[]> {
    const appDir = existsSync(path.join(input.workspaceRoot, "app"))
      ? path.join(input.workspaceRoot, "app")
      : input.workspaceRoot;
    const scripts = availableScripts(input.workspaceRoot);
    const results: TestRunResult[] = [];
    for (const command of SUITE_COMMANDS) {
      const scriptName = command.replace("npm run ", "");
      if (!scripts.has(scriptName)) {
        // Skip commands the project doesn't define rather than hard-failing.
        continue;
      }
      const r = await runCommand(command, {
        cwd: appDir,
        projectId: input.projectId,
        timeoutMs: 20 * 60_000,
        signal: input.signal,
        onLine: input.onLine,
      });
      const passed = r.exitCode === 0 && !r.timedOut;
      results.push({
        command,
        exitCode: r.exitCode,
        passed,
        durationMs: r.durationMs,
        stdoutTail: tailOf(r.stdout),
        stderrTail: tailOf(r.stderr),
        errorFingerprint: passed ? undefined : fingerprint(`${r.stdout}\n${r.stderr}`, command),
      });
      // Stop at the first failure — no point building if typecheck is red.
      if (!passed) break;
    }
    if (results.length === 0) {
      results.push({
        command: "(no test scripts found)",
        exitCode: 0,
        passed: true,
        durationMs: 0,
        stdoutTail: "No suite scripts defined in the generated project.",
        stderrTail: "",
      });
    }
    return results;
  }
}

/**
 * Deterministic runner for builder-pipeline tests. Yields results from a
 * scripted sequence: each call to `runSuite` returns the next entry.
 */
export class ScriptedTestRunner implements TestRunner {
  private index = 0;
  constructor(private readonly sequence: TestRunResult[][]) {}

  async runSuite(): Promise<TestRunResult[]> {
    const entry = this.sequence[Math.min(this.index, this.sequence.length - 1)];
    this.index += 1;
    return entry ?? [];
  }
}

/**
 * Offline-demo runner used with the `mock` provider. Since the mock provider
 * cannot actually `npm install` a generated project, running the real suite
 * would always fail on missing dependencies. Instead this simulates the
 * canonical narrative: the FIRST suite run for a project fails (triggering a
 * repair cycle), and every run after that passes — mirroring a real fix loop
 * without any network or install cost.
 */
export class SimulatedTestRunner implements TestRunner {
  private readonly counts = new Map<string, number>();

  async runSuite(input: { projectId: string }): Promise<TestRunResult[]> {
    const n = this.counts.get(input.projectId) ?? 0;
    this.counts.set(input.projectId, n + 1);
    if (n === 0) {
      return [
        {
          command: "npm run test",
          exitCode: 1,
          passed: false,
          durationMs: 8,
          stdoutTail: "1 failing",
          stderrTail: "AssertionError: core feature not yet implemented",
          errorFingerprint: "sim-first-fail",
        },
      ];
    }
    return [
      { command: "npm run typecheck", exitCode: 0, passed: true, durationMs: 4, stdoutTail: "ok", stderrTail: "" },
      { command: "npm run test", exitCode: 0, passed: true, durationMs: 6, stdoutTail: "all passing", stderrTail: "" },
    ];
  }
}
