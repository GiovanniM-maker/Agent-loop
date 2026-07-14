import { z } from "zod";

/**
 * Central contract for the Local App Builder.
 *
 * Every agent (Planner / Builder / Reviewer) returns JSON that is validated
 * against these schemas before the orchestrator will act on it. This is the
 * single source of truth for the shapes exchanged across the system — the
 * TypeScript types below are all *inferred* from the schemas so they can never
 * drift from what is actually validated at runtime.
 */

// ── Shared value objects ──────────────────────────────────────────────────

export const severitySchema = z.enum(["low", "medium", "high", "critical"]);
export type Severity = z.infer<typeof severitySchema>;

export const requirementSchema = z.object({
  id: z.string().min(1),
  description: z.string().min(1),
  priority: z.enum(["must", "should", "could"]).default("must"),
});
export type Requirement = z.infer<typeof requirementSchema>;

export const riskSchema = z.object({
  description: z.string().min(1),
  severity: severitySchema,
  mitigation: z.string().default(""),
});
export type Risk = z.infer<typeof riskSchema>;

export const integrationSchema = z.object({
  name: z.string().min(1),
  kind: z.enum(["database", "auth", "payment", "email", "storage", "other"]),
  required: z.boolean().default(false),
  notes: z.string().default(""),
});
export type Integration = z.infer<typeof integrationSchema>;

export const environmentVariableRequirementSchema = z.object({
  name: z.string().min(1),
  description: z.string().default(""),
  required: z.boolean().default(true),
  secret: z.boolean().default(false),
});
export type EnvironmentVariableRequirement = z.infer<
  typeof environmentVariableRequirementSchema
>;

export const architecturePlanSchema = z.object({
  stack: z.array(z.string().min(1)).min(1),
  components: z
    .array(
      z.object({
        name: z.string().min(1),
        responsibility: z.string().min(1),
      }),
    )
    .default([]),
  dataModel: z
    .array(
      z.object({
        entity: z.string().min(1),
        fields: z.array(z.string()).default([]),
      }),
    )
    .default([]),
  notes: z.string().default(""),
});
export type ArchitecturePlan = z.infer<typeof architecturePlanSchema>;

export const developmentTaskSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  description: z.string().min(1),
  dependsOn: z.array(z.string()).default([]),
  acceptance: z.array(z.string()).default([]),
  kind: z.enum(["feature", "scaffold", "test", "repair", "chore"]).default("feature"),
});
export type DevelopmentTask = z.infer<typeof developmentTaskSchema>;

export const acceptanceCriterionSchema = z.object({
  id: z.string().min(1),
  description: z.string().min(1),
  critical: z.boolean().default(true),
});
export type AcceptanceCriterion = z.infer<typeof acceptanceCriterionSchema>;

// ── Planner ───────────────────────────────────────────────────────────────

export const plannerOutputSchema = z.object({
  projectName: z.string().min(1),
  summary: z.string().min(1),
  users: z.array(z.string()).default([]),
  functionalRequirements: z.array(requirementSchema).default([]),
  nonFunctionalRequirements: z.array(requirementSchema).default([]),
  outOfScope: z.array(z.string()).default([]),
  risks: z.array(riskSchema).default([]),
  integrations: z.array(integrationSchema).default([]),
  environmentVariables: z.array(environmentVariableRequirementSchema).default([]),
  architecture: architecturePlanSchema,
  tasks: z.array(developmentTaskSchema).min(1),
  acceptanceCriteria: z.array(acceptanceCriterionSchema).min(1),
});
export type PlannerOutput = z.infer<typeof plannerOutputSchema>;

// ── Builder ──────────────────────────────────────────────────────────────

export const builderOutputSchema = z.object({
  taskId: z.string().min(1),
  status: z.enum(["completed", "blocked", "failed"]),
  summary: z.string().min(1),
  filesChanged: z.array(z.string()).default([]),
  commandsExecuted: z.array(z.string()).default([]),
  testsExecuted: z.array(z.string()).default([]),
  remainingIssues: z.array(z.string()).default([]),
  decisions: z.array(z.string()).default([]),
});
export type BuilderOutput = z.infer<typeof builderOutputSchema>;

// ── Reviewer ─────────────────────────────────────────────────────────────

export const reviewIssueSchema = z.object({
  title: z.string().min(1),
  severity: severitySchema,
  detail: z.string().default(""),
  file: z.string().optional(),
  reproduction: z.string().default(""),
  suggestedFix: z.string().default(""),
});
export type ReviewIssue = z.infer<typeof reviewIssueSchema>;

export const acceptanceCriterionResultSchema = z.object({
  id: z.string().min(1),
  passed: z.boolean(),
  evidence: z.string().default(""),
});
export type AcceptanceCriterionResult = z.infer<
  typeof acceptanceCriterionResultSchema
>;

export const reviewerOutputSchema = z.object({
  approved: z.boolean(),
  score: z.number().min(0).max(100),
  criticalIssues: z.array(reviewIssueSchema).default([]),
  majorIssues: z.array(reviewIssueSchema).default([]),
  minorIssues: z.array(reviewIssueSchema).default([]),
  acceptanceCriteriaResults: z.array(acceptanceCriterionResultSchema).default([]),
  recommendedNextAction: z.enum(["fix", "rerun-tests", "human-review", "complete"]),
});
export type ReviewerOutput = z.infer<typeof reviewerOutputSchema>;

// ── Test runner ──────────────────────────────────────────────────────────

export const testRunResultSchema = z.object({
  command: z.string(),
  exitCode: z.number().nullable(),
  passed: z.boolean(),
  durationMs: z.number(),
  stdoutTail: z.string(),
  stderrTail: z.string(),
  errorFingerprint: z.string().optional(),
});
export type TestRunResult = z.infer<typeof testRunResultSchema>;

/**
 * Parse arbitrary JSON-ish text into a validated value, tolerating models that
 * wrap JSON in prose or ```json fences. Throws a descriptive error on failure.
 */
export function parseStructured<T>(schema: z.ZodType<T>, raw: string): T {
  const json = extractJson(raw);
  const result = schema.safeParse(json);
  if (!result.success) {
    throw new Error(
      `Structured output failed validation: ${result.error.issues
        .map((i) => `${i.path.join(".") || "<root>"}: ${i.message}`)
        .join("; ")}`,
    );
  }
  return result.data;
}

/** Best-effort extraction of the first JSON object/array from a text blob. */
export function extractJson(raw: string): unknown {
  const trimmed = raw.trim();
  // Try a straight parse first.
  try {
    return JSON.parse(trimmed);
  } catch {
    // fall through
  }
  // Strip a ```json ... ``` fence if present.
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch?.[1]) {
    try {
      return JSON.parse(fenceMatch[1].trim());
    } catch {
      // fall through
    }
  }
  // Grab the outermost {...} or [...] span.
  const start = trimmed.search(/[{[]/);
  const end = Math.max(trimmed.lastIndexOf("}"), trimmed.lastIndexOf("]"));
  if (start !== -1 && end > start) {
    const candidate = trimmed.slice(start, end + 1);
    return JSON.parse(candidate);
  }
  throw new Error("No JSON payload found in agent output");
}
