import type {
  BuilderOutput,
  PlannerOutput,
  ReviewerOutput,
  TestRunResult,
} from "@/domain/schemas";

/**
 * Provider abstraction — isolates all Anthropic-specific code from the domain.
 * The orchestrator only ever talks to this interface, so the whole pipeline can
 * run against the deterministic `MockAgentProvider` in tests with zero API use.
 */

export interface PlannerInput {
  projectName: string;
  description: string;
  preferredStack?: string;
  integrations?: string[];
  allowDeploy: boolean;
}

export interface BuilderInput {
  workspaceRoot: string;
  spec: PlannerOutput;
  task: {
    id: string;
    title: string;
    description: string;
    kind: string;
    acceptance: string[];
  };
  /** Feedback from a failed test/review run, if this is a repair attempt. */
  repairContext?: {
    failedCommand?: string;
    errorExcerpt?: string;
    fingerprint?: string;
    reviewIssues?: string[];
  };
}

export interface ReviewerInput {
  workspaceRoot: string;
  spec: PlannerOutput;
  acceptanceCriteria: PlannerOutput["acceptanceCriteria"];
  testResults: TestRunResult[];
  builderSummaries: string[];
}

/** Token/cost usage a provider reports back for a single agent run. */
export interface RunUsage {
  model: string;
  inputTokens?: number;
  outputTokens?: number;
  cacheReadTokens?: number;
  cacheWriteTokens?: number;
  reportedCostUsd?: number;
}

export interface ProviderResult<T> {
  output: T;
  usage: RunUsage;
  /** Raw text the model returned, for logging/debugging (already safe to log). */
  raw?: string;
}

export interface RunContext {
  projectId: string;
  /** Called with incremental log lines for streaming. */
  onLog?: (message: string) => void;
  signal?: AbortSignal;
  maxTurns?: number;
}

export interface CodingAgentProvider {
  readonly name: string;
  runPlanner(input: PlannerInput, ctx: RunContext): Promise<ProviderResult<PlannerOutput>>;
  runBuilder(input: BuilderInput, ctx: RunContext): Promise<ProviderResult<BuilderOutput>>;
  runReviewer(input: ReviewerInput, ctx: RunContext): Promise<ProviderResult<ReviewerOutput>>;
}
