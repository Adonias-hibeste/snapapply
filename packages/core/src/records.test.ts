import { describe, expect, it } from "vitest";
import { DraftContent, JobDetails, QualityChecks, parseRecord } from "./records.js";

describe("records", () => {
  it("reads a full draft", () => {
    const d = parseRecord(DraftContent, {
      label: "Upwork proposal",
      subject: null,
      body: "Hi",
      answers: [{ question: "Q", answer: "A" }],
      gaps: ["no year"],
      unresolved: [],
    });
    expect(d.body).toBe("Hi");
    expect(d.gaps).toEqual(["no year"]);
  });

  it("falls back to empty values instead of failing", () => {
    expect(parseRecord(DraftContent, null)).toEqual({
      label: "",
      subject: null,
      body: "",
      answers: [],
      gaps: [],
      unresolved: [],
    });
    expect(parseRecord(DraftContent, { body: 5, gaps: "x" }).gaps).toEqual([]);
    expect(parseRecord(JobDetails, {}).kind).toBe("application");
    expect(parseRecord(QualityChecks, [{ name: "Length", state: "weird" }])).toEqual([
      { name: "Length", state: "not run" },
    ]);
    expect(parseRecord(QualityChecks, "nope")).toEqual([]);
  });
});
