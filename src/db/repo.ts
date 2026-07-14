import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, gt } from "drizzle-orm";
import { getDb, schema } from "./index";
import type { Project, ProjectEvent } from "@/domain/types";
import { limitsSchema } from "@/domain/types";
import type { ProjectPhase } from "@/domain/state-machine";
import type { DevelopmentTask } from "@/domain/schemas";

const now = () => Date.now();

// ── Serialization helpers ──────────────────────────────────────────────────

function rowToProject(row: typeof schema.projects.$inferSelect): Project {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    preferredStack: row.preferredStack ?? null,
    autonomyMode: row.autonomyMode === "supervised" ? "supervised" : "autonomous",
    allowDeploy: !!row.allowDeploy,
    integrations: (row.integrations as string[]) ?? [],
    phase: row.phase as ProjectPhase,
    limits: limitsSchema.parse(row.limits ?? {}),
    iterationCount: row.iterationCount,
    estimatedCostUsd: row.estimatedCostUsd,
    workspacePath: row.workspacePath,
    localUrl: row.localUrl ?? null,
    lastError: row.lastError ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

// ── Projects ───────────────────────────────────────────────────────────────

export interface NewProjectRow {
  name: string;
  description: string;
  preferredStack: string | null;
  autonomyMode: "supervised" | "autonomous";
  allowDeploy: boolean;
  integrations: string[];
  limits: unknown;
  workspacePath: string;
}

export function insertProject(input: NewProjectRow): Project {
  const db = getDb();
  const id = randomUUID();
  const ts = now();
  db.insert(schema.projects)
    .values({
      id,
      name: input.name,
      description: input.description,
      preferredStack: input.preferredStack,
      autonomyMode: input.autonomyMode,
      allowDeploy: input.allowDeploy,
      integrations: input.integrations,
      phase: "created",
      limits: limitsSchema.parse(input.limits ?? {}),
      iterationCount: 0,
      estimatedCostUsd: 0,
      workspacePath: input.workspacePath,
      localUrl: null,
      lastError: null,
      createdAt: ts,
      updatedAt: ts,
    })
    .run();
  return getProject(id)!;
}

export function getProject(id: string): Project | null {
  const db = getDb();
  const row = db.select().from(schema.projects).where(eq(schema.projects.id, id)).get();
  return row ? rowToProject(row) : null;
}

export function listProjects(): Project[] {
  const db = getDb();
  return db
    .select()
    .from(schema.projects)
    .orderBy(desc(schema.projects.createdAt))
    .all()
    .map(rowToProject);
}

export function updateProject(
  id: string,
  patch: Partial<{
    phase: ProjectPhase;
    iterationCount: number;
    estimatedCostUsd: number;
    localUrl: string | null;
    lastError: string | null;
  }>,
): Project | null {
  const db = getDb();
  db.update(schema.projects)
    .set({ ...patch, updatedAt: now() })
    .where(eq(schema.projects.id, id))
    .run();
  return getProject(id);
}

// ── Events (append-only) ────────────────────────────────────────────────────

export function appendEvent(evt: {
  projectId: string;
  type: string;
  phaseFrom?: string | null;
  phaseTo?: string | null;
  message?: string;
  data?: unknown;
}): void {
  const db = getDb();
  db.insert(schema.projectEvents)
    .values({
      projectId: evt.projectId,
      type: evt.type,
      phaseFrom: evt.phaseFrom ?? null,
      phaseTo: evt.phaseTo ?? null,
      message: evt.message ?? "",
      data: evt.data ?? null,
      createdAt: now(),
    })
    .run();
}

export function listEvents(projectId: string, afterId = 0): ProjectEvent[] {
  const db = getDb();
  return db
    .select()
    .from(schema.projectEvents)
    .where(
      afterId > 0
        ? and(eq(schema.projectEvents.projectId, projectId), gt(schema.projectEvents.id, afterId))
        : eq(schema.projectEvents.projectId, projectId),
    )
    .orderBy(asc(schema.projectEvents.id))
    .all()
    .map((r) => ({
      id: r.id,
      projectId: r.projectId,
      type: r.type,
      phaseFrom: r.phaseFrom,
      phaseTo: r.phaseTo,
      message: r.message,
      data: r.data,
      createdAt: r.createdAt,
    }));
}

// ── Development tasks ───────────────────────────────────────────────────────

export type TaskStatus = "pending" | "in_progress" | "completed" | "blocked" | "failed";

export function replaceTasks(projectId: string, tasks: DevelopmentTask[]): void {
  const db = getDb();
  db.delete(schema.developmentTasks).where(eq(schema.developmentTasks.projectId, projectId)).run();
  const ts = now();
  for (const t of tasks) {
    db.insert(schema.developmentTasks)
      .values({
        id: randomUUID(),
        projectId,
        taskId: t.id,
        title: t.title,
        description: t.description,
        kind: t.kind,
        status: "pending",
        dependsOn: t.dependsOn,
        acceptance: t.acceptance,
        attempts: 0,
        lastSummary: null,
        createdAt: ts,
        updatedAt: ts,
      })
      .run();
  }
}

export function addTask(projectId: string, t: DevelopmentTask): void {
  const db = getDb();
  const ts = now();
  db.insert(schema.developmentTasks)
    .values({
      id: randomUUID(),
      projectId,
      taskId: t.id,
      title: t.title,
      description: t.description,
      kind: t.kind,
      status: "pending",
      dependsOn: t.dependsOn,
      acceptance: t.acceptance,
      attempts: 0,
      lastSummary: null,
      createdAt: ts,
      updatedAt: ts,
    })
    .run();
}

export interface TaskRecord {
  rowId: string;
  taskId: string;
  title: string;
  description: string;
  kind: string;
  status: TaskStatus;
  dependsOn: string[];
  acceptance: string[];
  attempts: number;
  lastSummary: string | null;
}

function rowToTask(r: typeof schema.developmentTasks.$inferSelect): TaskRecord {
  return {
    rowId: r.id,
    taskId: r.taskId,
    title: r.title,
    description: r.description,
    kind: r.kind,
    status: r.status as TaskStatus,
    dependsOn: (r.dependsOn as string[]) ?? [],
    acceptance: (r.acceptance as string[]) ?? [],
    attempts: r.attempts,
    lastSummary: r.lastSummary ?? null,
  };
}

export function listTasks(projectId: string): TaskRecord[] {
  const db = getDb();
  return db
    .select()
    .from(schema.developmentTasks)
    .where(eq(schema.developmentTasks.projectId, projectId))
    .orderBy(asc(schema.developmentTasks.createdAt))
    .all()
    .map(rowToTask);
}

/** Next task whose dependencies are all completed. */
export function nextPendingTask(projectId: string): TaskRecord | null {
  const tasks = listTasks(projectId);
  const completed = new Set(tasks.filter((t) => t.status === "completed").map((t) => t.taskId));
  for (const t of tasks) {
    if (t.status === "pending" && t.dependsOn.every((d) => completed.has(d))) {
      return t;
    }
  }
  // Fallback: any pending task even if deps unmet (avoid deadlock on bad plans).
  return tasks.find((t) => t.status === "pending") ?? null;
}

export function updateTaskStatus(
  rowId: string,
  status: TaskStatus,
  opts: { incrementAttempts?: boolean; summary?: string } = {},
): void {
  const db = getDb();
  const current = db
    .select()
    .from(schema.developmentTasks)
    .where(eq(schema.developmentTasks.id, rowId))
    .get();
  db.update(schema.developmentTasks)
    .set({
      status,
      attempts: (current?.attempts ?? 0) + (opts.incrementAttempts ? 1 : 0),
      lastSummary: opts.summary ?? current?.lastSummary ?? null,
      updatedAt: now(),
    })
    .where(eq(schema.developmentTasks.id, rowId))
    .run();
}

// ── Agent runs ──────────────────────────────────────────────────────────────

export function recordAgentRun(run: {
  projectId: string;
  role: string;
  phase: string;
  input?: unknown;
  output?: unknown;
  ok: boolean;
  error?: string | null;
}): void {
  const db = getDb();
  db.insert(schema.agentRuns)
    .values({
      id: randomUUID(),
      projectId: run.projectId,
      role: run.role,
      phase: run.phase,
      input: run.input ?? null,
      output: run.output ?? null,
      ok: run.ok,
      error: run.error ?? null,
      createdAt: now(),
    })
    .run();
}

/** Latest structured output stored for a given agent role, if any. */
export function getLatestAgentOutput<T = unknown>(projectId: string, role: string): T | null {
  const db = getDb();
  const row = db
    .select()
    .from(schema.agentRuns)
    .where(and(eq(schema.agentRuns.projectId, projectId), eq(schema.agentRuns.role, role)))
    .orderBy(desc(schema.agentRuns.createdAt))
    .get();
  return (row?.output as T) ?? null;
}

// ── Managed processes ───────────────────────────────────────────────────────

export function recordProcess(p: {
  id: string;
  projectId: string;
  pid: number | null;
  command: string;
  port?: number | null;
}): void {
  const db = getDb();
  db.insert(schema.managedProcesses)
    .values({
      id: p.id,
      projectId: p.projectId,
      pid: p.pid,
      command: p.command,
      status: "running",
      port: p.port ?? null,
      createdAt: now(),
      endedAt: null,
    })
    .run();
}

export function endProcess(id: string, status: "exited" | "killed"): void {
  const db = getDb();
  db.update(schema.managedProcesses)
    .set({ status, endedAt: now() })
    .where(eq(schema.managedProcesses.id, id))
    .run();
}

export function listRunningProcesses(projectId?: string) {
  const db = getDb();
  const q = db.select().from(schema.managedProcesses);
  const rows = projectId
    ? q.where(and(eq(schema.managedProcesses.projectId, projectId), eq(schema.managedProcesses.status, "running"))).all()
    : q.where(eq(schema.managedProcesses.status, "running")).all();
  return rows;
}
