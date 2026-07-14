import { describe, expect, it } from "vitest";
import { redact, redactDeep, REDACTED } from "@/lib/secrets";

describe("secret redaction", () => {
  it("redacts exact env values", () => {
    const env = { ANTHROPIC_API_KEY: "sk-ant-abcdef1234567890xyz" };
    const out = redact("using key sk-ant-abcdef1234567890xyz now", env);
    expect(out).not.toContain("abcdef1234567890");
    expect(out).toContain(REDACTED);
  });

  it("redacts structural key patterns", () => {
    expect(redact("sk-ant-1234567890abcdefghij", {})).toContain(REDACTED);
    expect(redact("API_SECRET=supersecretvalue", {})).toContain(REDACTED);
    expect(redact("Authorization: Bearer eyJhbGciOi.foo.bar", {})).toContain(REDACTED);
  });

  it("redacts connection strings with inline creds", () => {
    expect(redact("postgres://user:pass@host:5432/db", {})).toContain(REDACTED);
  });

  it("leaves innocuous text alone", () => {
    expect(redact("just a normal log line", {})).toBe("just a normal log line");
  });

  it("deep-redacts secret-named keys in objects", () => {
    const obj = { token: "abcdef123456", nested: { password: "hunter2!!", ok: "fine" } };
    const out = redactDeep(obj, {});
    expect(out.token).toBe(REDACTED);
    expect(out.nested.password).toBe(REDACTED);
    expect(out.nested.ok).toBe("fine");
  });
});
