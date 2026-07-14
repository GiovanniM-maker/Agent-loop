import { describe, expect, it } from "vitest";
import { builderOutputSchema, extractJson, parseStructured, plannerOutputSchema } from "@/domain/schemas";

describe("structured output parsing", () => {
  it("parses raw JSON", () => {
    const out = parseStructured(builderOutputSchema, JSON.stringify({ taskId: "T1", status: "completed", summary: "done" }));
    expect(out.taskId).toBe("T1");
    expect(out.filesChanged).toEqual([]); // defaulted
  });

  it("parses JSON wrapped in a code fence and prose", () => {
    const raw = "Sure! Here is the result:\n```json\n{\n \"taskId\": \"T2\", \"status\": \"blocked\", \"summary\": \"x\"}\n```\nDone.";
    const out = parseStructured(builderOutputSchema, raw);
    expect(out.taskId).toBe("T2");
    expect(out.status).toBe("blocked");
  });

  it("extracts the outermost object from noisy text", () => {
    const raw = "prefix {\"a\":1,\"b\":{\"c\":2}} suffix";
    expect(extractJson(raw)).toEqual({ a: 1, b: { c: 2 } });
  });

  it("throws a descriptive error on schema violation", () => {
    expect(() => parseStructured(builderOutputSchema, JSON.stringify({ taskId: "T1", status: "nope", summary: "x" }))).toThrow(/status/);
  });

  it("throws when no JSON is present", () => {
    expect(() => parseStructured(plannerOutputSchema, "no json here at all")).toThrow();
  });
});
