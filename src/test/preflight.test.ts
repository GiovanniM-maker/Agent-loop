import { describe, expect, it } from "vitest";
import { runPreflight } from "@/lib/preflight";

describe("preflight", () => {
  it("passes for the mock provider (no credentials required)", async () => {
    const report = await runPreflight({ provider: "mock", allowDeploy: false });
    expect(report.ok).toBe(true);
    expect(report.requirements.find((r) => r.name.startsWith("Node"))?.status).toBe("available");
  });

  it("blocks the claude provider when ANTHROPIC_API_KEY is absent", async () => {
    const saved = process.env.ANTHROPIC_API_KEY;
    delete process.env.ANTHROPIC_API_KEY;
    try {
      const report = await runPreflight({ provider: "claude", allowDeploy: false });
      expect(report.ok).toBe(false);
      expect(report.requirements.some((r) => r.name === "ANTHROPIC_API_KEY" && r.status === "blocking-missing")).toBe(true);
    } finally {
      if (saved !== undefined) process.env.ANTHROPIC_API_KEY = saved;
    }
  });

  it("never exposes credential values in the report", async () => {
    process.env.ANTHROPIC_API_KEY = "sk-ant-shouldnotleak123456";
    try {
      const report = await runPreflight({ provider: "claude", allowDeploy: false });
      const serialized = JSON.stringify(report);
      expect(serialized).not.toContain("shouldnotleak");
    } finally {
      delete process.env.ANTHROPIC_API_KEY;
    }
  });
});
