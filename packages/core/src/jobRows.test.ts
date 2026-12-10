import { describe, expect, it } from "vitest";
import { isoDate } from "./jobRows.js";

describe("isoDate", () => {
  it.each([
    ["2026-11-30", "2026-11-30"],
    ["2026/11/30", "2026-11-30"],
    ["November 30, 2026", "2026-11-30"],
    ["Nov 30 2026", "2026-11-30"],
    ["Sept. 3, 2026", "2026-09-03"],
    ["30 November 2026", "2026-11-30"],
    ["1st December 2026", "2026-12-01"],
  ])("reads %s", (input, expected) => {
    expect(isoDate(input)).toBe(expected);
  });

  it.each([null, "", "03/04/2026", "November 30", "February 30, 2026", "soon", "2026-13-01"])(
    "leaves %s out",
    (input) => {
      expect(isoDate(input)).toBeNull();
    },
  );
});
