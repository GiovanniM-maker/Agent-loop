import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { drizzle, type BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import * as schema from "./schema";
import { DDL_STATEMENTS } from "./ddl";

/**
 * Database singleton. The path is configurable via APP_BUILDER_DB_PATH so tests
 * and the E2E run can use isolated files. The schema is applied idempotently on
 * first open, so `db:migrate` is technically optional but recommended.
 */

export type DB = BetterSQLite3Database<typeof schema>;

let cached: { db: DB; sqlite: Database.Database; path: string } | null = null;

export function dbPath(): string {
  return process.env.APP_BUILDER_DB_PATH ?? "./data/app-builder.sqlite";
}

export function applySchema(sqlite: Database.Database): void {
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");
  for (const stmt of DDL_STATEMENTS) sqlite.exec(stmt);
}

export function getDb(): DB {
  const target = dbPath();
  if (cached && cached.path === target) return cached.db;
  if (cached) {
    cached.sqlite.close();
    cached = null;
  }
  const resolved = path.resolve(target);
  const dir = path.dirname(resolved);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  const sqlite = new Database(resolved);
  applySchema(sqlite);
  const db = drizzle(sqlite, { schema });
  cached = { db, sqlite, path: target };
  return db;
}

/** For tests: close and forget the cached connection. */
export function closeDb(): void {
  if (cached) {
    cached.sqlite.close();
    cached = null;
  }
}

export { schema };
