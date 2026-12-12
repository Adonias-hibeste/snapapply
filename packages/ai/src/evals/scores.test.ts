import { describe, expect, it } from "vitest";
import { regressions } from "./scores.js";

describe("regressions", () => {
  const floor = { passed: { passed: 24, total: 40 } };
  it("passes at or above the floor", () => {
    expect(regressions(floor, { passed: { passed: 24, total: 40 } })).toEqual([]);
    expect(regressions(floor, { passed: { passed: 30, total: 40 } })).toEqual([]);
  });
  it("names a drop, a missing measure and a changed case count", () => {
    expect(regressions(floor, { passed: { passed: 23, total: 40 } })).toEqual([
      "passed: 23/40, floor 24",
    ]);
    expect(regressions(floor, {})).toEqual(["passed: missing from this run"]);
    expect(regressions(floor, { passed: { passed: 25, total: 41 } })[0]).toContain("41 cases");
  });
});
