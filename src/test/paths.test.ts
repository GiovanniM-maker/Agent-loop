import { describe, expect, it } from "vitest";
import { isWithin, PathTraversalError, safeResolve, workspacePathFor } from "@/lib/paths";

const root = "/tmp/ws/proj";

describe("path containment", () => {
  it("accepts paths inside the root", () => {
    expect(isWithin(root, `${root}/app/x.ts`)).toBe(true);
    expect(isWithin(root, "app/x.ts")).toBe(true);
    expect(isWithin(root, root)).toBe(true);
  });

  it("rejects traversal escapes", () => {
    expect(isWithin(root, "../secret")).toBe(false);
    expect(isWithin(root, `${root}/../../etc/passwd`)).toBe(false);
    expect(isWithin(root, "/etc/passwd")).toBe(false);
  });

  it("safeResolve returns absolute in-root path", () => {
    expect(safeResolve(root, "app/x.ts")).toBe(`${root}/app/x.ts`);
  });

  it("safeResolve throws on escape", () => {
    expect(() => safeResolve(root, "../../etc/passwd")).toThrow(PathTraversalError);
    expect(() => safeResolve(root, "/etc/passwd")).toThrow(PathTraversalError);
  });

  it("workspacePathFor rejects injection ids", () => {
    expect(() => workspacePathFor("/tmp/ws", "../evil")).toThrow();
    expect(() => workspacePathFor("/tmp/ws", "a/b")).toThrow();
    expect(workspacePathFor("/tmp/ws", "abc-123_DEF")).toBe("/tmp/ws/abc-123_DEF");
  });
});
