import { createServer } from "node:net";
import { runCommand } from "@/lib/process-manager";

/**
 * Preflight — verify the environment before a run starts. Each requirement is
 * classified so the orchestrator can refuse to start only when something
 * *blocking* is missing. Credential VALUES are never read into results.
 */

export type RequirementStatus = "available" | "optional-missing" | "blocking-missing" | "needs-approval";

export interface PreflightRequirement {
  name: string;
  status: RequirementStatus;
  detail: string;
}

export interface PreflightReport {
  ok: boolean; // false only if a blocking requirement is missing
  requirements: PreflightRequirement[];
}

async function commandExists(cmd: string, versionArg = "--version"): Promise<string | null> {
  try {
    const r = await runCommand(`${cmd} ${versionArg}`, { cwd: process.cwd(), timeoutMs: 10_000 });
    if (r.exitCode === 0) return (r.stdout || r.stderr).split("\n")[0]?.trim() ?? "ok";
    return null;
  } catch {
    return null;
  }
}

async function portFree(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const srv = createServer();
    srv.once("error", () => resolve(false));
    srv.once("listening", () => srv.close(() => resolve(true)));
    srv.listen(port, "127.0.0.1");
  });
}

export interface PreflightOptions {
  provider: string; // "mock" | "claude"
  allowDeploy: boolean;
  devPort?: number;
}

export async function runPreflight(opts: PreflightOptions): Promise<PreflightReport> {
  const reqs: PreflightRequirement[] = [];

  // Node version
  const major = Number(process.versions.node.split(".")[0]);
  reqs.push({
    name: "Node.js >= 20",
    status: major >= 20 ? "available" : "blocking-missing",
    detail: `node ${process.versions.node}`,
  });

  // npm
  const npm = await commandExists("npm");
  reqs.push({ name: "npm", status: npm ? "available" : "blocking-missing", detail: npm ?? "not found" });

  // git
  const git = await commandExists("git");
  reqs.push({ name: "git", status: git ? "available" : "optional-missing", detail: git ?? "not found (versioning disabled)" });

  // Provider credentials
  if (opts.provider === "claude") {
    const hasKey = !!process.env.ANTHROPIC_API_KEY;
    reqs.push({
      name: "ANTHROPIC_API_KEY",
      status: hasKey ? "available" : "blocking-missing",
      detail: hasKey ? "present (value hidden)" : "required for the claude provider",
    });
  } else {
    reqs.push({ name: "AI provider", status: "available", detail: "mock provider (no credentials needed)" });
  }

  // Dev port
  const port = opts.devPort ?? 3000;
  const free = await portFree(port);
  reqs.push({
    name: `Port ${port} free`,
    status: free ? "available" : "optional-missing",
    detail: free ? "available" : "in use — a different port will be chosen",
  });

  // Deploy authorization
  if (opts.allowDeploy) {
    reqs.push({ name: "Public deploy", status: "needs-approval", detail: "deploy pre-authorized; still gated per-action" });
  }

  const ok = !reqs.some((r) => r.status === "blocking-missing");
  return { ok, requirements: reqs };
}
