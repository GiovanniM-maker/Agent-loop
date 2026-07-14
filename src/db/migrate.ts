import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { applySchema, dbPath } from "./index";

/**
 * `npm run db:migrate` — creates/updates the SQLite schema idempotently.
 * Safe to run repeatedly.
 */
function main(): void {
  const target = path.resolve(dbPath());
  const dir = path.dirname(target);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  const sqlite = new Database(target);
  applySchema(sqlite);
  sqlite.close();
  console.log(`[db:migrate] schema applied at ${target}`);
}

main();
