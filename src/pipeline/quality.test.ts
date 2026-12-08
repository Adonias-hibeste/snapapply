import { describe, expect, it } from "vitest";
import { qualityReport } from "./quality.js";

const state = (report: ReturnType<typeof qualityReport>, name: string) =>
  report.find((q) => q.name === name)?.state;

describe("qualityReport", () => {
  it("marks every check passed when nothing failed", () => {
    const report = qualityReport([], [], true);
    expect(report.every((q) => q.state === "passed")).toBe(true);
  });

  it("marks a check fixed when an earlier round failed it", () => {
    const report = qualityReport([["Too long: 900 characters, the limit is 600."]], [], true);
    expect(state(report, "Length")).toBe("fixed");
    expect(state(report, "Banned phrases")).toBe("passed");
  });

  it("marks a check failed when it is still unresolved", () => {
    const report = qualityReport([], ['Missing the required code "BLUE-7" (start).'], true);
    expect(state(report, "Required items")).toBe("failed");
  });

  it("says the truth check did not run when the review never answered", () => {
    expect(state(qualityReport([], [], false), "Truth check")).toBe("not run");
  });
});
