import {
  builderOutputSchema,
  parseStructured,
  plannerOutputSchema,
  reviewerOutputSchema,
  type BuilderOutput,
  type PlannerOutput,
  type ReviewerOutput,
} from "@/domain/schemas";
import { evaluateCommand, evaluateFileAccess } from "@/lib/permissions";
import { redact } from "@/lib/secrets";
import type {
  BuilderInput,
  CodingAgentProvider,
  PlannerInput,
  ProviderResult,
  ReviewerInput,
  RunContext,
  RunUsage,
} from "./types";

/**
 * Real provider backed by the official Claude Agent SDK.
 *
 * Isolation: this is the ONLY file that imports the SDK. The orchestrator never
 * sees Anthropic-specific types. The SDK is imported dynamically so the app can
 * run in `mock` mode without the SDK's native/CLI bits being exercised.
 *
 * Requires ANTHROPIC_API_KEY in the environment (never logged).
 */

function modelFor(role: "planner" | "builder" | "reviewer"): string {
  const env = process.env;
  if (role === "planner") return env.APP_BUILDER_PLANNER_MODEL ?? "claude-sonnet-5";
  if (role === "builder") return env.APP_BUILDER_BUILDER_MODEL ?? "claude-sonnet-5";
  return env.APP_BUILDER_REVIEWER_MODEL ?? "claude-sonnet-5";
}

// Build a permission callback that routes every tool use through our evaluator.
function makeCanUseTool(workspaceRoot: string, allowDeploy: boolean) {
  return async (
    toolName: string,
    input: Record<string, unknown>,
  ): Promise<{ behavior: "allow"; updatedInput: Record<string, unknown> } | { behavior: "deny"; message: string }> => {
    // Bash / shell commands.
    if (toolName === "Bash" || toolName === "bash") {
      const command = String(input.command ?? "");
      const res = evaluateCommand({ command, workspaceRoot, allowDeploy });
      if (res.decision === "allow") return { behavior: "allow", updatedInput: input };
      return { behavior: "deny", message: `${res.decision}: ${res.reason}` };
    }
    // File writes/edits.
    if (["Write", "Edit", "NotebookEdit", "MultiEdit"].includes(toolName)) {
      const filePath = String(input.file_path ?? input.path ?? "");
      const res = evaluateFileAccess({ path: filePath, workspaceRoot, mode: "write" });
      if (res.decision === "allow") return { behavior: "allow", updatedInput: input };
      return { behavior: "deny", message: `${res.decision}: ${res.reason}` };
    }
    if (["Read", "Grep", "Glob"].includes(toolName)) {
      const filePath = String(input.file_path ?? input.path ?? workspaceRoot);
      const res = evaluateFileAccess({ path: filePath, workspaceRoot, mode: "read" });
      if (res.decision === "deny") return { behavior: "deny", message: res.reason };
      return { behavior: "allow", updatedInput: input };
    }
    // Everything else: allow read-only meta tools, otherwise be permissive for
    // the model's own bookkeeping tools (TodoWrite, etc.).
    return { behavior: "allow", updatedInput: input };
  };
}

interface RunResult {
  text: string;
  usage: RunUsage;
}

async function runQuery(
  prompt: string,
  opts: {
    model: string;
    cwd?: string;
    allowedTools?: string[];
    workspaceRoot?: string;
    allowDeploy?: boolean;
    ctx: RunContext;
  },
): Promise<RunResult> {
  // Dynamic import keeps the SDK out of the mock/test path.
  const sdk = await import("@anthropic-ai/claude-agent-sdk");
  const { query } = sdk as { query: (params: { prompt: string; options?: Record<string, unknown> }) => AsyncIterable<Record<string, unknown>> };

  const options: Record<string, unknown> = {
    model: opts.model,
    maxTurns: opts.ctx.maxTurns ?? 30,
    permissionMode: "default",
  };
  if (opts.cwd) options.cwd = opts.cwd;
  if (opts.allowedTools) options.allowedTools = opts.allowedTools;
  if (opts.workspaceRoot) {
    options.canUseTool = makeCanUseTool(opts.workspaceRoot, opts.allowDeploy ?? false);
  }
  if (opts.ctx.signal) options.abortController = abortControllerFrom(opts.ctx.signal);

  let finalText = "";
  const usage: RunUsage = { model: opts.model };

  for await (const message of query({ prompt, options })) {
    const type = message.type as string;
    if (type === "assistant") {
      const content = (message.message as { content?: Array<{ type: string; text?: string }> })?.content;
      const text = content?.filter((c) => c.type === "text").map((c) => c.text ?? "").join("") ?? "";
      if (text) opts.ctx.onLog?.(redact(text.slice(0, 400)));
    } else if (type === "result") {
      finalText = String(message.result ?? finalText);
      const u = message.usage as { input_tokens?: number; output_tokens?: number; cache_read_input_tokens?: number; cache_creation_input_tokens?: number } | undefined;
      usage.inputTokens = u?.input_tokens;
      usage.outputTokens = u?.output_tokens;
      usage.cacheReadTokens = u?.cache_read_input_tokens;
      usage.cacheWriteTokens = u?.cache_creation_input_tokens;
      const reported = message.total_cost_usd;
      if (typeof reported === "number") usage.reportedCostUsd = reported;
    }
  }
  return { text: finalText, usage };
}

function abortControllerFrom(signal: AbortSignal): AbortController {
  const ac = new AbortController();
  if (signal.aborted) ac.abort();
  else signal.addEventListener("abort", () => ac.abort(), { once: true });
  return ac;
}

const JSON_INSTRUCTION =
  "Return ONLY a single JSON object that conforms exactly to the requested schema. " +
  "No prose, no markdown fences. If you must think, do so in tool calls, but the final message must be JSON.";

export class ClaudeAgentSdkProvider implements CodingAgentProvider {
  readonly name = "claude";

  async runPlanner(input: PlannerInput, ctx: RunContext): Promise<ProviderResult<PlannerOutput>> {
    const model = modelFor("planner");
    const prompt = [
      "You are a Principal Software Architect producing a product plan.",
      `Project name: ${input.projectName}`,
      `Idea: ${input.description}`,
      input.preferredStack ? `Preferred stack: ${input.preferredStack}` : "",
      input.integrations?.length ? `Requested integrations: ${input.integrations.join(", ")}` : "",
      `Deploy pre-authorized: ${input.allowDeploy}`,
      "",
      "Produce a PlannerOutput JSON with: projectName, summary, users[], functionalRequirements[], nonFunctionalRequirements[], outOfScope[], risks[], integrations[], environmentVariables[], architecture{stack[],components[],dataModel[],notes}, tasks[] (atomic, ordered, with id/title/description/dependsOn/acceptance/kind), acceptanceCriteria[].",
      JSON_INSTRUCTION,
    ].filter(Boolean).join("\n");
    const { text, usage } = await runQuery(prompt, { model, allowedTools: [], ctx });
    const output = parseStructured(plannerOutputSchema, text);
    return { output, usage, raw: redact(text.slice(0, 2000)) };
  }

  async runBuilder(input: BuilderInput, ctx: RunContext): Promise<ProviderResult<BuilderOutput>> {
    const model = modelFor("builder");
    const prompt = [
      "You are a Senior Full-Stack Engineer implementing ONE task in an existing repository.",
      `Workspace root (stay inside it): ${input.workspaceRoot}`,
      `Task ${input.task.id}: ${input.task.title}`,
      `Description: ${input.task.description}`,
      `Acceptance: ${input.task.acceptance.join("; ")}`,
      input.repairContext
        ? `This is a REPAIR. Failed command: ${input.repairContext.failedCommand}. Error excerpt: ${redact(input.repairContext.errorExcerpt ?? "")}. Review issues: ${(input.repairContext.reviewIssues ?? []).join("; ")}`
        : "",
      "Inspect the repo, make real edits, run typecheck/tests as needed. Do NOT touch files outside the workspace or use undeclared credentials.",
      "When done, output a BuilderOutput JSON: {taskId,status,summary,filesChanged[],commandsExecuted[],testsExecuted[],remainingIssues[],decisions[]}.",
      JSON_INSTRUCTION,
    ].filter(Boolean).join("\n");
    const { text, usage } = await runQuery(prompt, {
      model,
      cwd: input.workspaceRoot,
      workspaceRoot: input.workspaceRoot,
      allowedTools: ["Read", "Write", "Edit", "Bash", "Grep", "Glob"],
      ctx,
    });
    const output = parseStructured(builderOutputSchema, text);
    return { output, usage, raw: redact(text.slice(0, 2000)) };
  }

  async runReviewer(input: ReviewerInput, ctx: RunContext): Promise<ProviderResult<ReviewerOutput>> {
    const model = modelFor("reviewer");
    const prompt = [
      "You are a skeptical QA Engineer. Do NOT trust the builder's claims — verify the real repository.",
      `Workspace root: ${input.workspaceRoot}`,
      `Spec summary: ${input.spec.summary}`,
      `Acceptance criteria: ${JSON.stringify(input.acceptanceCriteria)}`,
      `Latest test results: ${JSON.stringify(input.testResults.map((t) => ({ command: t.command, passed: t.passed, exitCode: t.exitCode })))}`,
      "Find missing features, placeholders, fake data, accessibility gaps. Approve only if all critical acceptance criteria pass.",
      "Output a ReviewerOutput JSON: {approved,score,criticalIssues[],majorIssues[],minorIssues[],acceptanceCriteriaResults[],recommendedNextAction}.",
      JSON_INSTRUCTION,
    ].join("\n");
    const { text, usage } = await runQuery(prompt, {
      model,
      cwd: input.workspaceRoot,
      workspaceRoot: input.workspaceRoot,
      allowedTools: ["Read", "Bash", "Grep", "Glob"],
      ctx,
    });
    const output = parseStructured(reviewerOutputSchema, text);
    return { output, usage, raw: redact(text.slice(0, 2000)) };
  }
}
