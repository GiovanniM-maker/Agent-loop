import { isWithin } from "./paths";

/**
 * Central permission evaluator.
 *
 * Every command an agent wants to run, and every file it wants to touch, is
 * evaluated here before execution. The policy has three outcomes:
 *   - "allow"    → safe, run automatically (within the workspace)
 *   - "deny"     → never allowed, refuse hard
 *   - "approval" → requires explicit human approval before proceeding
 *
 * This module is deliberately conservative and heavily tested. It does NOT
 * implement a "bypass all protections" mode.
 */

export type PermissionDecision = "allow" | "deny" | "approval";

export interface PermissionResult {
  decision: PermissionDecision;
  reason: string;
  rule: string;
}

export interface CommandRequest {
  /** The full command line, e.g. "npm run build" or "rm -rf /". */
  command: string;
  /** Absolute workspace root the command must operate within. */
  workspaceRoot: string;
  /** Whether the user pre-authorized deploy for this project. */
  allowDeploy?: boolean;
}

// Commands that are always safe inside the workspace.
const ALLOWED_PREFIXES: string[] = [
  "npm install",
  "npm ci",
  "npm run dev",
  "npm run build",
  "npm run start",
  "npm run test",
  "npm run test:e2e",
  "npm run test:integration",
  "npm run lint",
  "npm run typecheck",
  "npm run db:migrate",
  "npx playwright test",
  "npx playwright install", // no-op in this env, harmless
  "npx tsc",
  "npx vitest",
  "npx next",
  "node ",
  "git init",
  "git status",
  "git add",
  "git commit",
  "git diff",
  "git log",
  "git checkout",
  "git branch",
  "git restore",
  "mkdir",
  "ls",
  "cat",
];

// Commands / patterns that are NEVER allowed.
const DENY_PATTERNS: { pattern: RegExp; reason: string }[] = [
  { pattern: /\bsudo\b/, reason: "sudo / privilege escalation is forbidden" },
  { pattern: /rm\s+-rf?\s+(?:\/|~|\$HOME)(?:\s|$)/, reason: "destructive delete of system/home root" },
  { pattern: /\bmkfs\b|\b:\(\)\s*\{|\bdd\s+if=/, reason: "disk/format/fork-bomb operation" },
  { pattern: /curl[^|]*\|\s*(?:ba)?sh\b|wget[^|]*\|\s*(?:ba)?sh\b/, reason: "remote pipe-to-shell" },
  { pattern: /\bgit\s+push\s+.*--force\b|--force-with-lease/, reason: "force push is forbidden" },
  { pattern: /\.ssh\b|\.aws\b|\/etc\/(?:passwd|shadow|sudoers)/, reason: "access to credential/system files" },
  { pattern: /\bshutdown\b|\breboot\b|\bhalt\b/, reason: "system power control" },
  { pattern: /\bnpm\s+publish\b|\byarn\s+publish\b/, reason: "publishing packages is forbidden" },
  { pattern: /\bchown\b|\bchmod\s+[0-7]{3,4}\s+\//, reason: "system ownership/permission change" },
  { pattern: /\bmail\b\s|\bsendmail\b|\bcurl\b.*\bapi\.(?:sendgrid|mailgun)/, reason: "sending email is forbidden" },
];

// Commands / patterns that require explicit human approval.
const APPROVAL_PATTERNS: { pattern: RegExp; reason: string }[] = [
  { pattern: /\bvercel\b(?!\s+dev\b)|\bnetlify\s+deploy\b/, reason: "public deploy requires approval" },
  { pattern: /\bgit\s+push\b/, reason: "modifying a remote repository requires approval" },
  { pattern: /\bgit\s+remote\s+add\b/, reason: "adding a remote requires approval" },
  { pattern: /\bsupabase\b.*\b(?:projects?\s+create|db\s+push)\b/, reason: "creating cloud db / destructive migration requires approval" },
  { pattern: /\bprisma\s+migrate\s+(?:reset|deploy)\b/, reason: "destructive/production migration requires approval" },
  { pattern: /\bdrizzle-kit\s+drop\b/, reason: "destructive migration requires approval" },
  { pattern: /\bgh\s+repo\s+create\b|\baws\b|\bgcloud\b/, reason: "cloud resource / account creation requires approval" },
];

function firstMatch<T extends { pattern: RegExp; reason: string }>(
  rules: T[],
  command: string,
): T | undefined {
  return rules.find((r) => r.pattern.test(command));
}

export function evaluateCommand(req: CommandRequest): PermissionResult {
  const command = req.command.trim();
  if (!command) {
    return { decision: "deny", reason: "empty command", rule: "empty" };
  }

  // 1. Hard denials win over everything.
  const denied = firstMatch(DENY_PATTERNS, command);
  if (denied) {
    return { decision: "deny", reason: denied.reason, rule: "deny-pattern" };
  }

  // 2. Approval-gated actions.
  const approval = firstMatch(APPROVAL_PATTERNS, command);
  if (approval) {
    // Deploy specifically can be pre-authorized per project, but only the
    // local/dev flavor — public deploys still require approval each time.
    return { decision: "approval", reason: approval.reason, rule: "approval-pattern" };
  }

  // 3. Explicit allowlist inside the workspace.
  if (ALLOWED_PREFIXES.some((p) => command === p.trim() || command.startsWith(p))) {
    return { decision: "allow", reason: "allowlisted development command", rule: "allowlist" };
  }

  // 4. Anything else defaults to requiring approval (fail closed, not open).
  return {
    decision: "approval",
    reason: "command is not on the automatic allowlist",
    rule: "default-approval",
  };
}

export interface FileRequest {
  path: string;
  workspaceRoot: string;
  mode: "read" | "write";
}

/** Evaluate a file access request. Writes outside the workspace are denied. */
export function evaluateFileAccess(req: FileRequest): PermissionResult {
  const within = isWithin(req.workspaceRoot, req.path);
  if (within) {
    return { decision: "allow", reason: "path within workspace", rule: "workspace-scope" };
  }
  // Reads of sensitive locations are always denied.
  if (/\.ssh|\.aws|\/etc\/(?:passwd|shadow)|id_rsa/.test(req.path)) {
    return { decision: "deny", reason: "sensitive system path", rule: "sensitive-path" };
  }
  // Any write outside the workspace is denied outright.
  if (req.mode === "write") {
    return { decision: "deny", reason: "write outside workspace root", rule: "workspace-scope" };
  }
  // Reads outside the workspace require approval.
  return { decision: "approval", reason: "read outside workspace root", rule: "workspace-scope" };
}
