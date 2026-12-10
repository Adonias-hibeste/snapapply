import { describe, expect, it } from "vitest";
import { addDays, daysBetween, projectEnd, schedule, shiftMilestone } from "./timeline.js";
import { testDeal } from "./testDeal.js";

describe("timeline", () => {
  it("starts a milestone the day after what it depends on is reviewed", () => {
    const { dates, problems } = schedule(testDeal());
    expect(problems).toEqual([]);
    expect(dates.get("m1")).toEqual({
      id: "m1",
      start: "2027-01-04",
      end: "2027-01-23",
      reviewEnd: "2027-01-26",
    });
    expect(dates.get("m2")).toEqual({
      id: "m2",
      start: "2027-01-27",
      end: "2027-02-05",
      reviewEnd: "2027-02-07",
    });
    expect(projectEnd(dates, "2027-01-04")).toBe("2027-02-07");
    expect(projectEnd(new Map(), "2027-01-04")).toBe("2027-01-04");
  });

  it("moves later milestones when one shifts, never before their earliest start", () => {
    const deal = testDeal();
    const moved = schedule({ ...deal, milestones: shiftMilestone(deal.milestones, "m1", 5) });
    expect(moved.dates.get("m2")?.start).toBe("2027-02-01");
    const back = shiftMilestone(deal.milestones, "m1", -9);
    expect(back[0]?.lagDays).toBe(0);
  });

  it("waits for the latest of several dependencies, and treats 0 days as one day", () => {
    const deal = testDeal({
      milestones: [
        { id: "a", title: "A", durationDays: 2, reviewDays: 0, lagDays: 0, dependsOn: [] },
        { id: "b", title: "B", durationDays: 0, reviewDays: 0, lagDays: 0, dependsOn: [] },
        { id: "c", title: "C", durationDays: 1, reviewDays: 0, lagDays: 0, dependsOn: ["b", "a"] },
      ],
    });
    const { dates } = schedule(deal);
    expect(dates.get("b")).toMatchObject({ start: "2027-01-04", end: "2027-01-04" });
    expect(dates.get("c")?.start).toBe("2027-01-06");
  });

  it("reports loops and missing milestones instead of dates", () => {
    const deal = testDeal({
      milestones: [
        { id: "a", title: "A", durationDays: 1, reviewDays: 0, lagDays: 0, dependsOn: ["b"] },
        { id: "b", title: "B", durationDays: 1, reviewDays: 0, lagDays: 0, dependsOn: ["a"] },
        {
          id: "c",
          title: "C",
          durationDays: 1,
          reviewDays: 0,
          lagDays: 0,
          dependsOn: ["gone", "a"],
        },
      ],
    });
    const { dates, problems } = schedule(deal);
    expect(problems).toContainEqual({ kind: "unknown_dependency", id: "c", dependsOn: "gone" });
    expect(problems.filter((p) => p.kind === "cycle")).toHaveLength(1);
    expect(dates.size).toBe(0);
  });

  it("counts days in UTC", () => {
    expect(addDays("2027-02-28", 1)).toBe("2027-03-01");
    expect(daysBetween("2027-03-27", "2027-03-29")).toBe(2);
  });
});
