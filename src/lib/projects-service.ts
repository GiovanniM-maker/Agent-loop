import { mkdirSync } from "node:fs";
import { eq } from "drizzle-orm";
import { createProjectInputSchema, limitsSchema, type Project } from "@/domain/types";
import {
  getLatestAgentOutput,
  getProject,
  insertProject,
  listEvents,
  listProjects,
  listTasks,
  type TaskRecord,
} from "@/db/repo";
import { getDb, schema } from "@/db/index";
import type { PlannerOutput, ReviewerOutput, TestRunResult } from "@/domain/schemas";
import { workspacePathFor } from "./paths";
import { ensureAppBuilderDirs, writeStateJson } from "./workspace";
import { usageTracker, type ProjectUsage } from "./cost";

function setWorkspacePath(id: string, workspacePath: string): void {
  const db = getDb();
  db.update(schema.projects).set({ workspacePath, updatedAt: Date.now() }).where(eq(schema.projects.id, id)).run();
}

/** Create a project from validated user input and prepare its workspace. */
export function createProject(raw: unknown): Project {
  const input = createProjectInputSchema.parse(raw);
  const workspacesRoot = process.env.APP_BUILDER_WORKSPACES_DIR ?? "./workspaces";
  // Insert first to obtain the generated id, then bind the real workspace path.
  const created = insertProject({
    name: input.name,
    description: input.description,
    preferredStack: input.preferredStack ?? null,
    autonomyMode: input.autonomyMode,
    allowDeploy: input.allowDeploy,
    integrations: input.integrations,
    limits: limitsSchema.parse(input.limits ?? {}),
    workspacePath: "pending",
  });
  const workspacePath = workspacePathFor(workspacesRoot, created.id);
  mkdirSync(workspacePath, { recursive: true });
  ensureAppBuilderDirs(workspacePath);
  setWorkspacePath(created.id, workspacePath);
  const project = getProject(created.id)!;
  writeStateJson(workspacePath, project);
  return project;
}

export interface ProjectDetail {
  project: Project;
  tasks: TaskRecord[];
  usage: ProjectUsage;
  plan: PlannerOutput | null;
  review: ReviewerOutput | null;
  testResults: TestRunResult[] | null;
  recentEvents: ReturnType<typeof listEvents>;
}

export async function getProjectDetail(id: string): Promise<ProjectDetail | null> {
  const project = getProject(id);
  if (!project) return null;
  const usage = await usageTracker.getProjectUsage(id);
  return {
    project,
    tasks: listTasks(id),
    usage,
    plan: getLatestAgentOutput<PlannerOutput>(id, "planner"),
    review: getLatestAgentOutput<ReviewerOutput>(id, "reviewer"),
    testResults: getLatestAgentOutput<TestRunResult[]>(id, "tester"),
    recentEvents: listEvents(id).slice(-100),
  };
}

export function allProjects(): Project[] {
  return listProjects();
}
