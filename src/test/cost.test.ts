import { describe, expect, it } from "vitest";
import { estimateCostUsd, MODEL_PRICING } from "@/lib/cost";

describe("cost estimation", () => {
  it("computes cost from token counts and central pricing", () => {
    const cost = estimateCostUsd("claude-sonnet-5", { inputTokens: 1_000_000, outputTokens: 1_000_000 });
    const price = MODEL_PRICING["claude-sonnet-5"]!;
    expect(cost).toBeCloseTo(price.inputPerMTok + price.outputPerMTok, 6);
  });

  it("falls back to a default price for unknown models", () => {
    const cost = estimateCostUsd("unknown-model", { inputTokens: 1_000_000 });
    expect(cost).toBeCloseTo(MODEL_PRICING["claude-sonnet-5"]!.inputPerMTok, 6);
  });

  it("includes cache token pricing", () => {
    const cost = estimateCostUsd("claude-opus-4-8", { cacheReadTokens: 1_000_000 });
    expect(cost).toBeCloseTo(MODEL_PRICING["claude-opus-4-8"]!.cacheReadPerMTok, 6);
  });
});
