import { randomUUID } from "node:crypto";
import { execa, type ResultPromise } from "execa";
import { endProcess, recordProcess } from "@/db/repo";
import { redact } from "./secrets";

/**
 * Process manager.
 *
 * Runs child processes in their own process group so the whole tree can be
 * killed (no orphaned dev servers), captures bounded stdout/stderr, enforces
 * timeouts, and records PIDs in the DB so orphans can be reaped after a crash.
 */

export interface RunOptions {
  cwd: string;
  timeoutMs?: number;
  env?: Record<string, string>;
  projectId?: string;
  signal?: AbortSignal;
  maxOutputBytes?: number;
  onLine?: (line: string) => void;
}

export interface RunResult {
  command: string;
  exitCode: number | null;
  signal: NodeJS.Signals | null;
  stdout: string;
  stderr: string;
  durationMs: number;
  timedOut: boolean;
}

const DEFAULT_MAX_OUTPUT = 200_000; // ~200KB per stream

function tail(buf: string, max: number): string {
  return buf.length > max ? buf.slice(buf.length - max) : buf;
}

/** Run a command to completion (bounded). Never throws on non-zero exit. */
export async function runCommand(command: string, options: RunOptions): Promise<RunResult> {
  const start = Date.now();
  const [file, ...args] = command.split(/\s+/);
  const maxOut = options.maxOutputBytes ?? DEFAULT_MAX_OUTPUT;
  const procId = randomUUID();

  const child: ResultPromise = execa(file!, args, {
    cwd: options.cwd,
    env: { ...process.env, ...options.env },
    timeout: options.timeoutMs,
    reject: false,
    all: false,
    detached: process.platform !== "win32", // own process group on posix
    killSignal: "SIGTERM",
    forceKillAfterDelay: 5000,
  });

  if (options.projectId && child.pid) {
    recordProcess({ id: procId, projectId: options.projectId, pid: child.pid, command: redact(command) });
  }

  let stdout = "";
  let stderr = "";
  child.stdout?.on("data", (d: Buffer) => {
    const s = d.toString();
    stdout = tail(stdout + s, maxOut);
    if (options.onLine) for (const line of s.split("\n")) if (line.trim()) options.onLine(redact(line));
  });
  child.stderr?.on("data", (d: Buffer) => {
    const s = d.toString();
    stderr = tail(stderr + s, maxOut);
    if (options.onLine) for (const line of s.split("\n")) if (line.trim()) options.onLine(redact(line));
  });

  const onAbort = () => killTree(child.pid);
  options.signal?.addEventListener("abort", onAbort, { once: true });

  const result = await child;
  options.signal?.removeEventListener("abort", onAbort);

  if (options.projectId && child.pid) {
    endProcess(procId, result.isCanceled || result.timedOut ? "killed" : "exited");
  }

  return {
    command,
    exitCode: typeof result.exitCode === "number" ? result.exitCode : null,
    signal: (result.signal as NodeJS.Signals) ?? null,
    stdout,
    stderr,
    durationMs: Date.now() - start,
    timedOut: !!result.timedOut,
  };
}

/** Kill a process and its group (best effort, cross-platform). */
export function killTree(pid: number | undefined): void {
  if (!pid) return;
  try {
    if (process.platform === "win32") {
      execa("taskkill", ["/pid", String(pid), "/T", "/F"], { reject: false });
    } else {
      // Negative pid targets the whole process group.
      try {
        process.kill(-pid, "SIGTERM");
      } catch {
        process.kill(pid, "SIGTERM");
      }
    }
  } catch {
    // process already gone
  }
}

/**
 * Start a long-running server (e.g. `npm run dev`) without blocking. Returns a
 * handle to stop it. Used by the local deployment provider for health checks.
 */
export interface ServerHandle {
  pid: number | undefined;
  stop: () => void;
  procId: string;
}

export function startServer(command: string, options: RunOptions & { port?: number }): ServerHandle {
  const [file, ...args] = command.split(/\s+/);
  const procId = randomUUID();
  const child = execa(file!, args, {
    cwd: options.cwd,
    env: { ...process.env, ...options.env },
    reject: false,
    detached: process.platform !== "win32",
    stdio: ["ignore", "pipe", "pipe"],
  });
  if (options.projectId && child.pid) {
    recordProcess({ id: procId, projectId: options.projectId, pid: child.pid, command: redact(command), port: options.port ?? null });
  }
  child.stdout?.on("data", (d: Buffer) => {
    if (options.onLine) for (const line of d.toString().split("\n")) if (line.trim()) options.onLine(redact(line));
  });
  child.stderr?.on("data", (d: Buffer) => {
    if (options.onLine) for (const line of d.toString().split("\n")) if (line.trim()) options.onLine(redact(line));
  });
  return {
    pid: child.pid,
    procId,
    stop: () => {
      killTree(child.pid);
      if (options.projectId && child.pid) endProcess(procId, "killed");
    },
  };
}
