import { createHash } from "node:crypto";

/**
 * Error fingerprinting.
 *
 * The orchestrator refuses to loop forever on the same failure. To decide
 * whether two failures are "the same", we normalize their output (stripping
 * volatile bits like timestamps, memory addresses, absolute paths, line/column
 * numbers, and ansi codes) and hash the result. Identical fingerprints across
 * consecutive iterations trip the `maxConsecutiveSameFailure` guard.
 */

const ANSI = /\[[0-9;]*m/g;

export function normalizeForFingerprint(text: string): string {
  return text
    .replace(ANSI, "")
    // ISO timestamps
    .replace(/\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?Z?/g, "<TS>")
    // durations like 1234ms / 1.2s
    .replace(/\b\d+(?:\.\d+)?\s*(?:ms|s)\b/g, "<DUR>")
    // hex addresses
    .replace(/0x[0-9a-fA-F]+/g, "<ADDR>")
    // absolute unix/windows paths -> keep basename only
    .replace(/(?:\/[\w.-]+)+\/([\w.-]+)/g, "<PATH>/$1")
    .replace(/[A-Za-z]:\\[^\s:]+\\([\w.-]+)/g, "<PATH>/$1")
    // line:col markers
    .replace(/:\d+:\d+/g, ":<LN>:<COL>")
    .replace(/:\d+\b/g, ":<LN>")
    // long digit runs (pids, ports, ids)
    .replace(/\b\d{3,}\b/g, "<N>")
    .toLowerCase()
    .trim();
}

/**
 * Produce a short, stable fingerprint for a failure. `command` (if given) is
 * folded in so the same stderr under different commands stays distinct.
 */
export function fingerprint(text: string, command?: string): string {
  const normalized = normalizeForFingerprint(text);
  // Use the most salient lines: the first error-ish line plus the tail.
  const lines = normalized.split("\n").filter((l) => l.trim().length > 0);
  const errorLine =
    lines.find((l) => /error|fail|exception|cannot|not found|undefined/.test(l)) ?? "";
  const salient = [command ?? "", errorLine, lines.slice(-3).join("\n")].join("\n");
  return createHash("sha1").update(salient).digest("hex").slice(0, 16);
}
