import type { CodingAgentProvider } from "./types";
import { MockAgentProvider } from "./mock";
import { ClaudeAgentSdkProvider } from "./claude-sdk";

export * from "./types";
export { MockAgentProvider } from "./mock";
export { ClaudeAgentSdkProvider } from "./claude-sdk";

/**
 * Select the active provider from the environment. Defaults to `mock` so the
 * system is fully runnable with no credentials.
 */
export function getProvider(name?: string): CodingAgentProvider {
  const choice = (name ?? process.env.APP_BUILDER_PROVIDER ?? "mock").toLowerCase();
  if (choice === "claude") {
    if (!process.env.ANTHROPIC_API_KEY) {
      throw new Error(
        "APP_BUILDER_PROVIDER=claude requires ANTHROPIC_API_KEY to be set in the environment.",
      );
    }
    return new ClaudeAgentSdkProvider();
  }
  return new MockAgentProvider();
}
