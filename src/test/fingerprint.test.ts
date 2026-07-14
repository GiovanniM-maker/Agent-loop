import { describe, expect, it } from "vitest";
import { fingerprint, normalizeForFingerprint } from "@/lib/fingerprint";

describe("error fingerprinting", () => {
  it("is stable across volatile details", () => {
    const a = "2026-07-14T10:00:00Z Error: cannot find module at /home/a/src/x.ts:12:4 (231ms)";
    const b = "2026-07-14T11:22:33Z Error: cannot find module at /home/b/src/x.ts:99:1 (7ms)";
    expect(fingerprint(a)).toBe(fingerprint(b));
  });

  it("distinguishes genuinely different errors", () => {
    expect(fingerprint("Error: type mismatch on foo")).not.toBe(fingerprint("Error: missing semicolon"));
  });

  it("folds the command into the fingerprint", () => {
    const err = "Error: something failed";
    expect(fingerprint(err, "npm run test")).not.toBe(fingerprint(err, "npm run build"));
  });

  it("normalizes timestamps and paths", () => {
    const n = normalizeForFingerprint("at /a/b/c/file.ts:10:2 0xDEADBEEF 12345");
    expect(n).not.toContain("deadbeef");
    expect(n).toContain("<addr>");
    expect(n).toContain("<n>");
  });
});
