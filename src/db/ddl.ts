/**
 * Idempotent DDL for the builder database.
 *
 * Kept as plain SQL so `npm run db:migrate` works with zero code-gen step and
 * so the schema is auditable in one place. Mirrors `schema.ts`.
 */
export const DDL_STATEMENTS: string[] = [
  `CREATE TABLE IF NOT EXISTS projects (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL,
    preferred_stack TEXT,
    autonomy_mode TEXT NOT NULL DEFAULT 'autonomous',
    allow_deploy INTEGER NOT NULL DEFAULT 0,
    integrations TEXT NOT NULL DEFAULT '[]',
    phase TEXT NOT NULL DEFAULT 'created',
    limits TEXT NOT NULL,
    iteration_count INTEGER NOT NULL DEFAULT 0,
    estimated_cost_usd REAL NOT NULL DEFAULT 0,
    workspace_path TEXT NOT NULL,
    local_url TEXT,
    last_error TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS project_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id TEXT NOT NULL,
    type TEXT NOT NULL,
    phase_from TEXT,
    phase_to TEXT,
    message TEXT NOT NULL DEFAULT '',
    data TEXT,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_events_project ON project_events(project_id, id)`,
  `CREATE TABLE IF NOT EXISTS development_tasks (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL,
    task_id TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    kind TEXT NOT NULL DEFAULT 'feature',
    status TEXT NOT NULL DEFAULT 'pending',
    depends_on TEXT NOT NULL DEFAULT '[]',
    acceptance TEXT NOT NULL DEFAULT '[]',
    attempts INTEGER NOT NULL DEFAULT 0,
    last_summary TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_tasks_project ON development_tasks(project_id, status)`,
  `CREATE TABLE IF NOT EXISTS agent_runs (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL,
    role TEXT NOT NULL,
    phase TEXT NOT NULL,
    input TEXT,
    output TEXT,
    ok INTEGER NOT NULL DEFAULT 1,
    error TEXT,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_runs_project ON agent_runs(project_id, created_at)`,
  `CREATE TABLE IF NOT EXISTS usage_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id TEXT NOT NULL,
    model TEXT NOT NULL,
    role TEXT NOT NULL,
    phase TEXT NOT NULL,
    input_tokens INTEGER NOT NULL DEFAULT 0,
    output_tokens INTEGER NOT NULL DEFAULT 0,
    cache_read_tokens INTEGER NOT NULL DEFAULT 0,
    cache_write_tokens INTEGER NOT NULL DEFAULT 0,
    cost_usd REAL NOT NULL DEFAULT 0,
    estimated INTEGER NOT NULL DEFAULT 1,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_usage_project ON usage_events(project_id)`,
  `CREATE TABLE IF NOT EXISTS managed_processes (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL,
    pid INTEGER,
    command TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'running',
    port INTEGER,
    created_at INTEGER NOT NULL,
    ended_at INTEGER
  )`,
  `CREATE INDEX IF NOT EXISTS idx_proc_project ON managed_processes(project_id, status)`,
];
