import { runPreflight } from "./index";

/** `npm run doctor` — prints a preflight report for the current environment. */
async function main(): Promise<void> {
  const provider = process.env.APP_BUILDER_PROVIDER ?? "mock";
  const report = await runPreflight({ provider, allowDeploy: false });
  console.log(`\nLocal App Builder — doctor (provider: ${provider})\n`);
  for (const r of report.requirements) {
    const icon =
      r.status === "available" ? "OK  " : r.status === "optional-missing" ? "WARN" : r.status === "needs-approval" ? "GATE" : "FAIL";
    console.log(`  [${icon}] ${r.name} — ${r.detail}`);
  }
  console.log(`\nResult: ${report.ok ? "ready" : "BLOCKED (fix FAIL items)"}\n`);
  process.exit(report.ok ? 0 : 1);
}

void main();
