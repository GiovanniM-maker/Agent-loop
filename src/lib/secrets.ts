/**
 * Secret redaction.
 *
 * Logs, event payloads, and anything shown in the UI pass through `redact()`
 * so credential values never land on disk or screen. We redact by:
 *   1. known sensitive env-var values (exact-value match), and
 *   2. structural patterns (API keys, bearer tokens, connection strings).
 */

const SENSITIVE_ENV_KEYS = [
  "ANTHROPIC_API_KEY",
  "OPENAI_API_KEY",
  "AWS_SECRET_ACCESS_KEY",
  "AWS_ACCESS_KEY_ID",
  "GITHUB_TOKEN",
  "GH_TOKEN",
  "SUPABASE_SERVICE_ROLE_KEY",
  "DATABASE_URL",
  "VERCEL_TOKEN",
];

const REDACTED = "[REDACTED]";

/** Patterns that look like secrets regardless of the env. */
const PATTERNS: RegExp[] = [
  // Anthropic / OpenAI style keys
  /sk-[A-Za-z0-9_-]{16,}/g,
  /\bsk-ant-[A-Za-z0-9_-]{16,}\b/g,
  // GitHub tokens
  /\bgh[pousr]_[A-Za-z0-9]{20,}\b/g,
  // Bearer tokens in headers
  /(Authorization:\s*Bearer\s+)[A-Za-z0-9._-]+/gi,
  // Generic KEY=VALUE where key name signals a secret
  /\b([A-Z0-9_]*(?:SECRET|TOKEN|PASSWORD|API_KEY|PRIVATE_KEY)[A-Z0-9_]*)\s*[=:]\s*("?)([^\s"']+)\2/gi,
  // Postgres/other connection strings with inline credentials
  /\b([a-z]+):\/\/[^\s:@/]+:[^\s:@/]+@[^\s]+/gi,
];

/** Collect current sensitive env values (non-empty) to redact by exact value. */
function sensitiveValues(env: Record<string, string | undefined> = process.env): string[] {
  const vals: string[] = [];
  for (const key of SENSITIVE_ENV_KEYS) {
    const v = env[key];
    if (v && v.length >= 6) vals.push(v);
  }
  return vals;
}

/** Redact secrets from a string. */
export function redact(input: string, env: Record<string, string | undefined> = process.env): string {
  if (!input) return input;
  let out = input;

  // 1. Exact env-value matches first (highest confidence).
  for (const val of sensitiveValues(env)) {
    out = out.split(val).join(REDACTED);
  }

  // 2. Structural patterns.
  for (const pattern of PATTERNS) {
    out = out.replace(pattern, (match, ...groups) => {
      // For KEY=VALUE and Authorization patterns we keep the key/prefix.
      if (/^Authorization:/i.test(match)) {
        return `${groups[0] ?? "Authorization: Bearer "}${REDACTED}`;
      }
      const keyLike = typeof groups[0] === "string" && /SECRET|TOKEN|PASSWORD|API_KEY|PRIVATE_KEY/i.test(groups[0]);
      if (keyLike) {
        return `${groups[0]}=${REDACTED}`;
      }
      return REDACTED;
    });
  }

  return out;
}

/** Deep-redact an arbitrary JSON-serializable value. */
export function redactDeep<T>(value: T, env: Record<string, string | undefined> = process.env): T {
  const seen = new WeakSet<object>();
  const walk = (v: unknown): unknown => {
    if (typeof v === "string") return redact(v, env);
    if (v === null || typeof v !== "object") return v;
    if (seen.has(v as object)) return "[Circular]";
    seen.add(v as object);
    if (Array.isArray(v)) return v.map(walk);
    const out: Record<string, unknown> = {};
    for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
      // Redact obviously-secret keys entirely by name.
      if (/secret|token|password|api[_-]?key|private[_-]?key/i.test(k) && typeof val === "string") {
        out[k] = REDACTED;
      } else {
        out[k] = walk(val);
      }
    }
    return out;
  };
  return walk(value) as T;
}

export { SENSITIVE_ENV_KEYS, REDACTED };
