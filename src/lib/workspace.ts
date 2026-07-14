import { mkdirSync, writeFileSync, existsSync, readFileSync } from "node:fs";
import path from "node:path";
import type { PlannerOutput, ReviewerOutput, TestRunResult } from "@/domain/schemas";
import type { Project } from "@/domain/types";
import { safeResolve } from "./paths";
import { redactDeep } from "./secrets";

/**
 * Read/write the portable `.app-builder/` artifacts inside a workspace. SQLite
 * is the source of truth; these files are a human-readable, git-committable
 * mirror of the key information.
 */

export function appBuilderDir(workspaceRoot: string): string {
  return safeResolve(workspaceRoot, ".app-builder");
}

export function ensureAppBuilderDirs(workspaceRoot: string): void {
  const base = appBuilderDir(workspaceRoot);
  mkdirSync(base, { recursive: true });
  mkdirSync(path.join(base, "logs"), { recursive: true });
}

function writeArtifact(workspaceRoot: string, name: string, content: string): void {
  const file = safeResolve(appBuilderDir(workspaceRoot), name);
  writeFileSync(file, content, "utf8");
}

export function writeStateJson(workspaceRoot: string, project: Project): void {
  writeArtifact(
    workspaceRoot,
    "state.json",
    JSON.stringify(redactDeep({
      id: project.id,
      name: project.name,
      phase: project.phase,
      iterationCount: project.iterationCount,
      estimatedCostUsd: project.estimatedCostUsd,
      localUrl: project.localUrl,
      updatedAt: project.updatedAt,
    }), null, 2),
  );
}

export function writePlanArtifacts(workspaceRoot: string, plan: PlannerOutput): void {
  writeArtifact(
    workspaceRoot,
    "product-spec.md",
    [
      `# ${plan.projectName}`,
      "",
      `## Summary`,
      plan.summary,
      "",
      `## Users`,
      ...plan.users.map((u) => `- ${u}`),
      "",
      `## Functional requirements`,
      ...plan.functionalRequirements.map((r) => `- **${r.id}** (${r.priority}): ${r.description}`),
      "",
      `## Non-functional requirements`,
      ...plan.nonFunctionalRequirements.map((r) => `- **${r.id}**: ${r.description}`),
      "",
      `## Out of scope`,
      ...plan.outOfScope.map((o) => `- ${o}`),
      "",
      `## Risks`,
      ...plan.risks.map((r) => `- (${r.severity}) ${r.description} — _mitigation:_ ${r.mitigation}`),
    ].join("\n"),
  );

  writeArtifact(
    workspaceRoot,
    "architecture.md",
    [
      `# Architecture`,
      "",
      `## Stack`,
      ...plan.architecture.stack.map((s) => `- ${s}`),
      "",
      `## Components`,
      ...plan.architecture.components.map((c) => `- **${c.name}**: ${c.responsibility}`),
      "",
      `## Data model`,
      ...plan.architecture.dataModel.map((d) => `- **${d.entity}**: ${d.fields.join(", ")}`),
      "",
      plan.architecture.notes,
    ].join("\n"),
  );

  writeArtifact(workspaceRoot, "tasks.json", JSON.stringify(plan.tasks, null, 2));
  writeArtifact(
    workspaceRoot,
    "acceptance-criteria.json",
    JSON.stringify(plan.acceptanceCriteria, null, 2),
  );
}

export function appendDecision(workspaceRoot: string, decision: string): void {
  const file = safeResolve(appBuilderDir(workspaceRoot), "decisions.md");
  const prefix = existsSync(file) ? readFileSync(file, "utf8") : "# Decision log\n\n";
  writeFileSync(file, `${prefix}- ${decision}\n`, "utf8");
}

export function writeTestResults(workspaceRoot: string, results: TestRunResult[]): void {
  writeArtifact(workspaceRoot, "test-results.json", JSON.stringify(results, null, 2));
}

export function writeReviewResults(workspaceRoot: string, review: ReviewerOutput): void {
  writeArtifact(workspaceRoot, "review-results.json", JSON.stringify(review, null, 2));
}

export function writeFinalReport(workspaceRoot: string, markdown: string): void {
  writeArtifact(workspaceRoot, "final-report.md", markdown);
}
