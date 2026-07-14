import { sql } from "drizzle-orm";
import { integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

/**
 * Drizzle schema — the typed view of the SQLite database that holds the
 * builder's OWN state (not the generated projects). The raw DDL that creates
 * these tables lives in `ddl.ts` and is applied by `npm run db:migrate`.
 */

export const projects = sqliteTable("projects", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  description: text("description").notNull(),
  preferredStack: text("preferred_stack"),
  autonomyMode: text("autonomy_mode").notNull().default("autonomous"),
  allowDeploy: integer("allow_deploy", { mode: "boolean" }).notNull().default(false),
  integrations: text("integrations", { mode: "json" }).notNull().default(sql`'[]'`),
  phase: text("phase").notNull().default("created"),
  limits: text("limits", { mode: "json" }).notNull(),
  iterationCount: integer("iteration_count").notNull().default(0),
  estimatedCostUsd: real("estimated_cost_usd").notNull().default(0),
  workspacePath: text("workspace_path").notNull(),
  localUrl: text("local_url"),
  lastError: text("last_error"),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

export const projectEvents = sqliteTable("project_events", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  projectId: text("project_id").notNull(),
  type: text("type").notNull(),
  phaseFrom: text("phase_from"),
  phaseTo: text("phase_to"),
  message: text("message").notNull().default(""),
  data: text("data", { mode: "json" }),
  createdAt: integer("created_at").notNull(),
});

export const developmentTasks = sqliteTable("development_tasks", {
  id: text("id").primaryKey(),
  projectId: text("project_id").notNull(),
  taskId: text("task_id").notNull(),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  kind: text("kind").notNull().default("feature"),
  status: text("status").notNull().default("pending"),
  dependsOn: text("depends_on", { mode: "json" }).notNull().default(sql`'[]'`),
  acceptance: text("acceptance", { mode: "json" }).notNull().default(sql`'[]'`),
  attempts: integer("attempts").notNull().default(0),
  lastSummary: text("last_summary"),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

export const agentRuns = sqliteTable("agent_runs", {
  id: text("id").primaryKey(),
  projectId: text("project_id").notNull(),
  role: text("role").notNull(), // planner | builder | reviewer
  phase: text("phase").notNull(),
  input: text("input", { mode: "json" }),
  output: text("output", { mode: "json" }),
  ok: integer("ok", { mode: "boolean" }).notNull().default(true),
  error: text("error"),
  createdAt: integer("created_at").notNull(),
});

export const usageEvents = sqliteTable("usage_events", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  projectId: text("project_id").notNull(),
  model: text("model").notNull(),
  role: text("role").notNull(),
  phase: text("phase").notNull(),
  inputTokens: integer("input_tokens").notNull().default(0),
  outputTokens: integer("output_tokens").notNull().default(0),
  cacheReadTokens: integer("cache_read_tokens").notNull().default(0),
  cacheWriteTokens: integer("cache_write_tokens").notNull().default(0),
  costUsd: real("cost_usd").notNull().default(0),
  estimated: integer("estimated", { mode: "boolean" }).notNull().default(true),
  createdAt: integer("created_at").notNull(),
});

export const managedProcesses = sqliteTable("managed_processes", {
  id: text("id").primaryKey(),
  projectId: text("project_id").notNull(),
  pid: integer("pid"),
  command: text("command").notNull(),
  status: text("status").notNull().default("running"), // running | exited | killed
  port: integer("port"),
  createdAt: integer("created_at").notNull(),
  endedAt: integer("ended_at"),
});
