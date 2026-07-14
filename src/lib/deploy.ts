import { existsSync } from "node:fs";
import path from "node:path";
import type { Project } from "@/domain/types";
import { startServer, type ServerHandle } from "./process-manager";

/**
 * Deployment abstraction. Only the local provider is implemented for the MVP;
 * the interface is here so cloud providers (e.g. Vercel) can be added later
 * behind the same approval-gated policy. No public deploy happens without
 * explicit approval (enforced by the permission evaluator).
 */

export interface DeploymentPreflight {
  ok: boolean;
  reasons: string[];
}

export interface DeploymentResult {
  ok: boolean;
  url: string | null;
  handle?: ServerHandle;
  detail: string;
}

export interface DeploymentProvider {
  readonly name: string;
  preflight(project: Project): Promise<DeploymentPreflight>;
  deploy(project: Project, opts: { port: number; onLine?: (l: string) => void }): Promise<DeploymentResult>;
}

async function httpHealthy(url: string, timeoutMs = 30_000): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(3000) });
      if (res.ok || res.status < 500) return true;
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  return false;
}

export class LocalDeploymentProvider implements DeploymentProvider {
  readonly name = "local";

  async preflight(project: Project): Promise<DeploymentPreflight> {
    const appDir = path.join(project.workspacePath, "app");
    const reasons: string[] = [];
    if (!existsSync(appDir)) reasons.push("app directory missing");
    if (!existsSync(path.join(appDir, "package.json"))) reasons.push("package.json missing");
    return { ok: reasons.length === 0, reasons };
  }

  async deploy(
    project: Project,
    opts: { port: number; onLine?: (l: string) => void },
  ): Promise<DeploymentResult> {
    const appDir = path.join(project.workspacePath, "app");
    const url = `http://127.0.0.1:${opts.port}`;
    const handle = startServer(`npm run start -- --port ${opts.port}`, {
      cwd: appDir,
      projectId: project.id,
      port: opts.port,
      onLine: opts.onLine,
    });
    const healthy = await httpHealthy(url);
    if (!healthy) {
      handle.stop();
      return { ok: false, url: null, detail: "server did not become healthy in time" };
    }
    return { ok: true, url, handle, detail: "local server healthy" };
  }
}
