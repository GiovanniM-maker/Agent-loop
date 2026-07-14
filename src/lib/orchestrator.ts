import type { PlannerOutput, ReviewerOutput, TestRunResult } from "@/domain/schemas";
import { developmentTaskSchema } from "@/domain/schemas";
import { assertTransition, isTerminalPhase, type ProjectPhase } from "@/domain/state-machine";
import type { Project } from "@/domain/types";
import {
  addTask,
  getLatestAgentOutput,
  getProject,
  listTasks,
  nextPendingTask,
  recordAgentRun,
  replaceTasks,
  updateProject,
  updateTaskStatus,
} from "@/db/repo";
import { emitEvent, log } from "./bus";
import { checkLimits } from "./limits";
import { fingerprint } from "./fingerprint";
import { runPreflight } from "./preflight";
import { scaffoldWorkspace } from "./scaffold";
import {
  appendDecision,
  writeFinalReport,
  writePlanArtifacts,
  writeReviewResults,
  writeStateJson,
  writeTestResults,
} from "./workspace";
import type { CodingAgentProvider } from "./providers/types";
import { RealTestRunner, SimulatedTestRunner, type TestRunner } from "./test-runner";
import { SqliteUsageTracker, type UsageTracker } from "./cost";

/**
 * Deterministic orchestrator.
 *
 * The state machine — not the language model — drives the flow. Each call to
 * `advance()` performs exactly one phase step and persists a checkpoint, which
 * makes the whole run resumable and unit-testable step by step. `run()` loops
 * `advance()` until the project reaches a terminal or paused state.
 */

export interface OrchestratorDeps {
  provider: CodingAgentProvider;
  testRunner: TestRunner;
  usage: UsageTracker;
  workspacesRoot: string;
  now: () => number;
  signal?: AbortSignal;
}

export function defaultDeps(provider: CodingAgentProvider, overrides: Partial<OrchestratorDeps> = {}): OrchestratorDeps {
  // The mock/offline provider pairs with a simulated runner (a generated
  // project has no installed deps to run a real suite against). A live provider
  // uses the real runner.
  const defaultRunner: TestRunner = provider.name === "mock" ? new SimulatedTestRunner() : new RealTestRunner();
  return {
    provider,
    testRunner: overrides.testRunner ?? defaultRunner,
    usage: overrides.usage ?? new SqliteUsageTracker(),
    workspacesRoot: overrides.workspacesRoot ?? process.env.APP_BUILDER_WORKSPACES_DIR ?? "./workspaces",
    now: overrides.now ?? Date.now,
    signal: overrides.signal,
  };
}

// Per-run in-memory session state (not persisted; safe to reset on resume).
interface Session {
  startedAtMs: number;
  consecutiveSameFailures: number;
  lastFailureFingerprint: string | null;
  steps: number;
}

const HARD_STEP_CAP = 1000;

function loadProject(id: string): Project {
  const p = getProject(id);
  if (!p) throw new Error(`Project not found: ${id}`);
  return p;
}

async function transition(id: string, to: ProjectPhase, message: string, data?: unknown): Promise<Project> {
  const current = loadProject(id);
  assertTransition(current.phase, to);
  const updated = updateProject(id, { phase: to })!;
  emitEvent({ projectId: id, type: "transition", phaseFrom: current.phase, phaseTo: to, message, data });
  writeStateJson(updated.workspacePath, updated);
  return updated;
}

async function recordUsageAndCost(deps: OrchestratorDeps, project: Project, role: string, usage: { model: string; inputTokens?: number; outputTokens?: number; cacheReadTokens?: number; cacheWriteTokens?: number; reportedCostUsd?: number }): Promise<number> {
  await deps.usage.recordUsage({ projectId: project.id, role, phase: project.phase, ...usage });
  const total = (await deps.usage.getProjectUsage(project.id)).totalCostUsd;
  updateProject(project.id, { estimatedCostUsd: total });
  return total;
}

/** Advance the project by exactly one phase step. Returns the new phase. */
export async function advance(id: string, deps: OrchestratorDeps, session: Session): Promise<ProjectPhase> {
  const project = loadProject(id);
  const phase = project.phase;

  switch (phase) {
    case "created":
      await transition(id, "preflight", "Starting preflight checks");
      return "preflight";

    case "preflight": {
      const report = await runPreflight({ provider: deps.provider.name, allowDeploy: project.allowDeploy });
      emitEvent({ projectId: id, type: "preflight", message: report.ok ? "Preflight passed" : "Preflight blocked", data: report });
      if (!report.ok) {
        const blockers = report.requirements.filter((r) => r.status === "blocking-missing").map((r) => r.name);
        updateProject(id, { lastError: `Preflight blocked: ${blockers.join(", ")}` });
        await transition(id, "blocked", "Blocking requirement missing");
        return "blocked";
      }
      await transition(id, "planning", "Planning");
      return "planning";
    }

    case "planning": {
      const result = await deps.provider.runPlanner(
        {
          projectName: project.name,
          description: project.description,
          preferredStack: project.preferredStack ?? undefined,
          integrations: project.integrations,
          allowDeploy: project.allowDeploy,
        },
        { projectId: id, onLog: (m) => log(id, m), signal: deps.signal, maxTurns: project.limits.maxAgentTurnsPerRun },
      );
      recordAgentRun({ projectId: id, role: "planner", phase, output: result.output, ok: true });
      await recordUsageAndCost(deps, project, "planner", result.usage);
      replaceTasks(id, result.output.tasks);
      emitEvent({ projectId: id, type: "plan", message: `Plan ready: ${result.output.tasks.length} tasks`, data: { taskCount: result.output.tasks.length } });
      await transition(id, "scaffolding", "Scaffolding workspace");
      return "scaffolding";
    }

    case "scaffolding": {
      const plan = getLatestAgentOutput<PlannerOutput>(id, "planner");
      if (!plan) {
        updateProject(id, { lastError: "No plan available for scaffolding" });
        await transition(id, "failed", "Missing plan");
        return "failed";
      }
      const res = scaffoldWorkspace(project.workspacePath, plan);
      writePlanArtifacts(project.workspacePath, plan);
      emitEvent({ projectId: id, type: "scaffold", message: `Scaffolded ${res.filesWritten.length} files`, data: { files: res.filesWritten } });
      await transition(id, "implementing", "Implementing tasks");
      return "implementing";
    }

    case "implementing": {
      const plan = getLatestAgentOutput<PlannerOutput>(id, "planner")!;
      const task = nextPendingTask(id);
      if (!task) {
        await transition(id, "testing", "All tasks implemented; running tests");
        return "testing";
      }
      updateTaskStatus(task.rowId, "in_progress");
      log(id, `Building task ${task.taskId}: ${task.title}`);
      const result = await deps.provider.runBuilder(
        {
          workspaceRoot: project.workspacePath,
          spec: plan,
          task: { id: task.taskId, title: task.title, description: task.description, kind: task.kind, acceptance: task.acceptance },
        },
        { projectId: id, onLog: (m) => log(id, m), signal: deps.signal, maxTurns: project.limits.maxAgentTurnsPerRun },
      );
      recordAgentRun({ projectId: id, role: "builder", phase, input: { taskId: task.taskId }, output: result.output, ok: result.output.status === "completed" });
      await recordUsageAndCost(deps, project, "builder", result.usage);
      for (const d of result.output.decisions) appendDecision(project.workspacePath, `[${task.taskId}] ${d}`);

      if (result.output.status === "completed") {
        updateTaskStatus(task.rowId, "completed", { summary: result.output.summary });
        emitEvent({ projectId: id, type: "task", message: `Task ${task.taskId} completed`, data: { filesChanged: result.output.filesChanged } });
      } else {
        updateTaskStatus(task.rowId, "failed", { incrementAttempts: true, summary: result.output.summary });
        emitEvent({ projectId: id, type: "task", message: `Task ${task.taskId} ${result.output.status}`, data: { remainingIssues: result.output.remainingIssues } });
        const attempts = (listTasks(id).find((t) => t.rowId === task.rowId)?.attempts) ?? 1;
        if (attempts >= project.limits.maxConsecutiveSameFailure) {
          updateProject(id, { lastError: `Task ${task.taskId} failed ${attempts} times` });
          await transition(id, "blocked", `Task ${task.taskId} repeatedly failed`);
          return "blocked";
        }
        // reset it to pending so it retries on the next implementing step
        updateTaskStatus(task.rowId, "pending");
      }
      // Stay in implementing to pick up the next task (self-loop).
      return "implementing";
    }

    case "testing": {
      // A test cycle counts as one iteration for limit purposes.
      const iteration = project.iterationCount + 1;
      updateProject(id, { iterationCount: iteration });
      const results = await deps.testRunner.runSuite({ projectId: id, workspaceRoot: project.workspacePath, phase, signal: deps.signal, onLine: (l) => log(id, l) });
      writeTestResults(project.workspacePath, results);
      recordAgentRun({ projectId: id, role: "tester", phase, output: results, ok: results.every((r) => r.passed) });
      const failed = results.filter((r) => !r.passed);
      emitEvent({ projectId: id, type: "test", message: failed.length ? `${failed.length} test command(s) failed` : "All tests passed", data: results });

      if (failed.length === 0) {
        session.consecutiveSameFailures = 0;
        session.lastFailureFingerprint = null;
        await transition(id, "reviewing", "Reviewing");
        return "reviewing";
      }

      // Track repeated identical failures.
      const combined = failed.map((f) => f.errorFingerprint ?? fingerprint(f.stderrTail + f.stdoutTail, f.command)).join("|");
      if (combined === session.lastFailureFingerprint) session.consecutiveSameFailures += 1;
      else {
        session.consecutiveSameFailures = 1;
        session.lastFailureFingerprint = combined;
      }
      await transition(id, "fixing", "Creating repair task");
      return "fixing";
    }

    case "fixing": {
      const results = getLatestAgentOutput<TestRunResult[]>(id, "tester") ?? [];
      const failed = results.filter((r) => !r.passed);
      const first = failed[0];
      const repairId = `REPAIR-${Date.now().toString(36)}`;
      const task = developmentTaskSchema.parse({
        id: repairId,
        title: `Fix failing: ${first?.command ?? "tests"}`,
        description: `A suite command failed. Diagnose and fix.\nCommand: ${first?.command}\nExit: ${first?.exitCode}\nStderr tail:\n${(first?.stderrTail ?? "").slice(0, 1500)}`,
        dependsOn: [],
        acceptance: ["The previously failing command passes"],
        kind: "repair",
      });
      addTask(id, task);
      emitEvent({ projectId: id, type: "repair", message: `Created repair task ${repairId}`, data: { command: first?.command, fingerprint: first?.errorFingerprint } });
      await transition(id, "implementing", "Implementing repair");
      return "implementing";
    }

    case "reviewing": {
      const plan = getLatestAgentOutput<PlannerOutput>(id, "planner")!;
      const results = getLatestAgentOutput<TestRunResult[]>(id, "tester") ?? [];
      const builderSummaries = listTasks(id).map((t) => t.lastSummary ?? "").filter(Boolean);
      const result = await deps.provider.runReviewer(
        { workspaceRoot: project.workspacePath, spec: plan, acceptanceCriteria: plan.acceptanceCriteria, testResults: results, builderSummaries },
        { projectId: id, onLog: (m) => log(id, m), signal: deps.signal, maxTurns: project.limits.maxAgentTurnsPerRun },
      );
      recordAgentRun({ projectId: id, role: "reviewer", phase, output: result.output, ok: result.output.approved });
      await recordUsageAndCost(deps, project, "reviewer", result.usage);
      writeReviewResults(project.workspacePath, result.output);
      emitEvent({ projectId: id, type: "review", message: `Review ${result.output.approved ? "approved" : "rejected"} (score ${result.output.score})`, data: result.output });

      if (result.output.approved) {
        await finalize(id, deps, plan, result.output);
        await transition(id, "completed", "Project completed");
        return "completed";
      }
      // Convert critical/major issues into repair tasks.
      const issues = [...result.output.criticalIssues, ...result.output.majorIssues];
      for (const [i, issue] of issues.entries()) {
        addTask(id, developmentTaskSchema.parse({
          id: `REVIEW-${Date.now().toString(36)}-${i}`,
          title: `Address: ${issue.title}`,
          description: `${issue.detail}\nSuggested fix: ${issue.suggestedFix}`,
          dependsOn: [],
          acceptance: [issue.title],
          kind: "repair",
        }));
      }
      await transition(id, "fixing", "Addressing review issues");
      return "fixing";
    }

    default:
      // Terminal or awaiting states: nothing to do.
      return phase;
  }
}

async function finalize(id: string, deps: OrchestratorDeps, plan: PlannerOutput, review: ReviewerOutput): Promise<void> {
  const project = loadProject(id);
  const usage = await deps.usage.getProjectUsage(id);
  const tasks = listTasks(id);
  const report = [
    `# Final report — ${project.name}`,
    "",
    `Generated by Local App Builder using the **${deps.provider.name}** provider.`,
    "",
    `## Outcome`,
    `- Review score: ${review.score}/100 (${review.approved ? "approved" : "not approved"})`,
    `- Tasks: ${tasks.filter((t) => t.status === "completed").length}/${tasks.length} completed`,
    `- Iterations: ${project.iterationCount}`,
    `- Estimated cost: $${usage.totalCostUsd.toFixed(4)}${usage.estimated ? " (estimated)" : ""}`,
    "",
    `## What was built`,
    plan.summary,
    "",
    `## How to run`,
    "```bash",
    `cd ${project.workspacePath}/app`,
    "npm install",
    "npm run dev",
    "```",
    "",
    `## Remaining limitations`,
    ...(review.minorIssues.length ? review.minorIssues.map((i) => `- ${i.title}`) : ["- None reported"]),
  ].join("\n");
  writeFinalReport(project.workspacePath, report);
  emitEvent({ projectId: id, type: "final", message: "Final report written", data: { costUsd: usage.totalCostUsd } });
}

/** Loop `advance()` until a terminal/paused state or a limit breach. */
export async function run(id: string, deps: OrchestratorDeps): Promise<ProjectPhase> {
  const session: Session = { startedAtMs: deps.now(), consecutiveSameFailures: 0, lastFailureFingerprint: null, steps: 0 };

  for (;;) {
    if (deps.signal?.aborted) {
      updateProject(id, { lastError: "Cancelled" });
      const p = loadProject(id);
      if (!isTerminalPhase(p.phase) && p.phase !== "cancelled") await transition(id, "cancelled", "Run cancelled");
      return "cancelled";
    }

    const project = loadProject(id);
    if (isTerminalPhase(project.phase) || project.phase === "blocked" || project.phase === "awaiting_requirements") {
      return project.phase;
    }

    // Limit enforcement before every step.
    const breach = checkLimits(project.limits, {
      iterationCount: project.iterationCount,
      estimatedCostUsd: project.estimatedCostUsd,
      startedAtMs: session.startedAtMs,
      nowMs: deps.now(),
      consecutiveSameFailures: session.consecutiveSameFailures,
      activeAgents: 1,
    });
    if (breach) {
      updateProject(id, { lastError: breach.message });
      emitEvent({ projectId: id, type: "limit", message: `Limit reached: ${breach.message}` });
      await transition(id, "blocked", breach.message);
      return "blocked";
    }

    if (session.steps++ > HARD_STEP_CAP) {
      updateProject(id, { lastError: "Hard step cap reached" });
      await transition(id, "blocked", "Hard step cap reached");
      return "blocked";
    }

    try {
      await advance(id, deps, session);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      updateProject(id, { lastError: message });
      emitEvent({ projectId: id, type: "error", message: `Step failed: ${message}` });
      const p = loadProject(id);
      if (!isTerminalPhase(p.phase)) await transition(id, "failed", message).catch(() => undefined);
      return "failed";
    }
  }
}

export { type Session };
