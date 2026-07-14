import { getProject, updateProject } from "@/db/repo";
import { isTerminalPhase } from "@/domain/state-machine";
import { emitEvent } from "./bus";
import { getProvider } from "./providers";
import { defaultDeps, run } from "./orchestrator";

/**
 * Run registry — the process-wide manager of active orchestrations. Ensures at
 * most one run per project, exposes cancellation, and (on module load) can reap
 * projects that were mid-flight when the app crashed.
 *
 * Kept on `globalThis` so Next.js dev hot-reload doesn't spawn duplicates.
 */

interface ActiveRun {
  abort: AbortController;
  promise: Promise<unknown>;
}

const KEY = "__app_builder_runs__";

function registry(): Map<string, ActiveRun> {
  const g = globalThis as unknown as Record<string, Map<string, ActiveRun> | undefined>;
  if (!g[KEY]) g[KEY] = new Map();
  return g[KEY]!;
}

export function isRunning(projectId: string): boolean {
  return registry().has(projectId);
}

/** Start (or resume) a project's orchestration in the background. Non-blocking. */
export function startRun(projectId: string): { started: boolean; reason?: string } {
  const project = getProject(projectId);
  if (!project) return { started: false, reason: "not found" };
  if (isTerminalPhase(project.phase)) return { started: false, reason: `already ${project.phase}` };
  if (isRunning(projectId)) return { started: false, reason: "already running" };

  const abort = new AbortController();
  let provider;
  try {
    provider = getProvider();
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    updateProject(projectId, { lastError: message });
    emitEvent({ projectId, type: "error", message });
    return { started: false, reason: message };
  }

  const deps = defaultDeps(provider, { signal: abort.signal });
  emitEvent({ projectId, type: "run", message: `Run started (provider: ${provider.name})` });

  const promise = run(projectId, deps)
    .catch((err) => {
      const message = err instanceof Error ? err.message : String(err);
      emitEvent({ projectId, type: "error", message: `Run crashed: ${message}` });
    })
    .finally(() => {
      registry().delete(projectId);
      const p = getProject(projectId);
      emitEvent({ projectId, type: "run", message: `Run finished (phase: ${p?.phase})` });
    });

  registry().set(projectId, { abort, promise });
  return { started: true };
}

/** Request cancellation of a running project. */
export function stopRun(projectId: string): { stopped: boolean; reason?: string } {
  const active = registry().get(projectId);
  if (!active) return { stopped: false, reason: "not running" };
  active.abort.abort();
  emitEvent({ projectId, type: "run", message: "Cancellation requested" });
  return { stopped: true };
}

/** Await a run's completion (used by tests / graceful shutdown). */
export async function awaitRun(projectId: string): Promise<void> {
  const active = registry().get(projectId);
  if (active) await active.promise;
}
