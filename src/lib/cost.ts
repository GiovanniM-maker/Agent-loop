import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db/index";

/**
 * Cost tracking.
 *
 * Prices are centralized here (never hard-coded across the codebase) and are
 * clearly labeled as estimates. Update `MODEL_PRICING` when Anthropic changes
 * pricing. Values are USD per 1M tokens.
 *
 * Source figures reflect published Anthropic pricing as of mid-2026 and are
 * used only for *estimation* — actual billed cost comes from the provider's
 * reported `total_cost_usd` when available.
 */
export interface ModelPrice {
  inputPerMTok: number;
  outputPerMTok: number;
  cacheReadPerMTok: number;
  cacheWritePerMTok: number;
}

export const MODEL_PRICING: Record<string, ModelPrice> = {
  "claude-sonnet-5": { inputPerMTok: 3, outputPerMTok: 15, cacheReadPerMTok: 0.3, cacheWritePerMTok: 3.75 },
  "claude-opus-4-8": { inputPerMTok: 5, outputPerMTok: 25, cacheReadPerMTok: 0.5, cacheWritePerMTok: 6.25 },
  "claude-haiku-4-5": { inputPerMTok: 1, outputPerMTok: 5, cacheReadPerMTok: 0.1, cacheWritePerMTok: 1.25 },
};

const DEFAULT_PRICE: ModelPrice = MODEL_PRICING["claude-sonnet-5"]!;

export interface UsageEvent {
  projectId: string;
  model: string;
  role: string;
  phase: string;
  inputTokens?: number;
  outputTokens?: number;
  cacheReadTokens?: number;
  cacheWriteTokens?: number;
  /** If the provider reported an exact cost, pass it here (marks estimated=false). */
  reportedCostUsd?: number;
}

export interface ProjectUsage {
  projectId: string;
  totalCostUsd: number;
  inputTokens: number;
  outputTokens: number;
  events: number;
  estimated: boolean;
}

export function estimateCostUsd(model: string, tokens: {
  inputTokens?: number;
  outputTokens?: number;
  cacheReadTokens?: number;
  cacheWriteTokens?: number;
}): number {
  const price = MODEL_PRICING[model] ?? DEFAULT_PRICE;
  const inM = (tokens.inputTokens ?? 0) / 1_000_000;
  const outM = (tokens.outputTokens ?? 0) / 1_000_000;
  const crM = (tokens.cacheReadTokens ?? 0) / 1_000_000;
  const cwM = (tokens.cacheWriteTokens ?? 0) / 1_000_000;
  return (
    inM * price.inputPerMTok +
    outM * price.outputPerMTok +
    crM * price.cacheReadPerMTok +
    cwM * price.cacheWritePerMTok
  );
}

export interface UsageTracker {
  recordUsage(event: UsageEvent): Promise<void>;
  getProjectUsage(projectId: string): Promise<ProjectUsage>;
  canContinue(projectId: string, limitUsd: number): Promise<boolean>;
}

export class SqliteUsageTracker implements UsageTracker {
  async recordUsage(event: UsageEvent): Promise<void> {
    const estimated = event.reportedCostUsd === undefined;
    const cost = estimated
      ? estimateCostUsd(event.model, event)
      : event.reportedCostUsd!;
    const db = getDb();
    db.insert(schema.usageEvents)
      .values({
        projectId: event.projectId,
        model: event.model,
        role: event.role,
        phase: event.phase,
        inputTokens: event.inputTokens ?? 0,
        outputTokens: event.outputTokens ?? 0,
        cacheReadTokens: event.cacheReadTokens ?? 0,
        cacheWriteTokens: event.cacheWriteTokens ?? 0,
        costUsd: cost,
        estimated,
        createdAt: Date.now(),
      })
      .run();
  }

  async getProjectUsage(projectId: string): Promise<ProjectUsage> {
    const db = getDb();
    const rows = db
      .select()
      .from(schema.usageEvents)
      .where(eq(schema.usageEvents.projectId, projectId))
      .all();
    let total = 0;
    let inTok = 0;
    let outTok = 0;
    let anyEstimated = false;
    for (const r of rows) {
      total += r.costUsd;
      inTok += r.inputTokens;
      outTok += r.outputTokens;
      if (r.estimated) anyEstimated = true;
    }
    return {
      projectId,
      totalCostUsd: total,
      inputTokens: inTok,
      outputTokens: outTok,
      events: rows.length,
      estimated: anyEstimated,
    };
  }

  async canContinue(projectId: string, limitUsd: number): Promise<boolean> {
    const usage = await this.getProjectUsage(projectId);
    return usage.totalCostUsd < limitUsd;
  }
}

export const usageTracker: UsageTracker = new SqliteUsageTracker();
