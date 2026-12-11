import { describe, expect, it } from "vitest";
import { check } from "./checker.js";
import {
  addItem,
  addMilestone,
  addPaymentStep,
  depositFromSchedule,
  fillSchedule,
  minorToInput,
  moveRow,
  parsePercent,
  parseQuantity,
  removeItem,
  removeMilestone,
  removePaymentStep,
  resizeMilestone,
  updateItem,
  updateMilestone,
  updatePaymentStep,
} from "./edits.js";
import { testDeal } from "./testDeal.js";

let n = 0;
const newId = () => `n${String(++n)}`;

describe("deal edits", () => {
  it("adds, changes, moves and removes items without touching the original", () => {
    const deal = testDeal();
    const added = addItem(deal, newId);
    expect(added.items).toHaveLength(4);
    expect(added.items.at(-1)).toMatchObject({ label: "Item", optional: false, selected: true });
    expect(addItem(deal, newId, true).items.at(-1)).toMatchObject({
      label: "Add-on",
      optional: true,
      selected: false,
    });
    expect(deal.items).toHaveLength(3);
    const priced = updateItem(deal, "i1", { unitPrice: 100_000n });
    expect(check(priced).totals.total.amount).toBe(200_000n);
    expect(removeItem(deal, "i2").items.map((i) => i.id)).toEqual(["i1", "a1"]);
    expect(moveRow(deal.items, "i2", -1).map((i) => i.id)).toEqual(["i2", "i1", "a1"]);
    expect(moveRow(deal.items, "i1", -1)).toBe(deal.items);
    expect(moveRow(deal.items, "zz", 1)).toBe(deal.items);
  });

  it("adds milestones after the last and keeps the order when one is removed", () => {
    const deal = addMilestone(testDeal(), newId);
    const added = deal.milestones.at(-1);
    expect(added?.dependsOn).toEqual(["m2"]);
    expect(addMilestone({ ...deal, milestones: [] }, newId).milestones[0]?.dependsOn).toEqual([]);
    const removed = removeMilestone(deal, "m2");
    expect(removed.milestones.find((m) => m.id === added?.id)?.dependsOn).toEqual(["m1"]);
    expect(check(removed).issues.map((i) => i.code)).toContain("unknown_milestone");
    expect(removeMilestone(deal, "zz")).toBe(deal);
    expect(updateMilestone(deal, "m1", { title: "Alpha" }).milestones[0]?.title).toBe("Alpha");
    expect(resizeMilestone(deal, "m1", 0).milestones[0]?.durationDays).toBe(1);
    expect(resizeMilestone(deal, "m1", 9.6).milestones[0]?.durationDays).toBe(10);
  });

  it("adds payments with what's left, and fixes the schedule and deposit in one click", () => {
    const deal = testDeal();
    const short = updatePaymentStep(deal, "p3", { bp: 1000 });
    expect(check(short).ok).toBe(false);
    const fixed = fillSchedule(short);
    expect(fixed && check(fixed).ok).toBe(true);
    const more = addPaymentStep(short, newId);
    expect(more.schedule.at(-1)).toMatchObject({
      bp: 2000,
      due: { kind: "on_milestone", milestoneId: "m2" },
    });
    expect(addPaymentStep({ ...deal, milestones: [] }, newId).schedule.at(-1)?.due).toEqual({
      kind: "on_signing",
    });
    expect(fillSchedule({ ...deal, schedule: [] })).toBeNull();
    expect(fillSchedule(updatePaymentStep(deal, "p1", { bp: 10_000 }))).toBeNull();
    expect(removePaymentStep(deal, "p2").schedule).toHaveLength(2);

    const deposit = depositFromSchedule(updatePaymentStep(deal, "p1", { bp: 2500 }));
    expect(deposit.deposit).toEqual({ kind: "percent", bp: 2500 });
    expect(depositFromSchedule(removePaymentStep(deal, "p1")).deposit).toBeNull();
  });

  it("reads quantities and percentages typed by hand, and writes amounts back", () => {
    expect(parseQuantity("1.5")).toBe(1500);
    expect(parseQuantity("1,200")).toBe(1_200_000);
    expect(parseQuantity("2")).toBe(2000);
    expect(parseQuantity("1.2345")).toBeNull();
    expect(parseQuantity("-1")).toBeNull();
    expect(parsePercent("12.5%")).toBe(1250);
    expect(parsePercent("100")).toBe(10_000);
    expect(parsePercent("101")).toBeNull();
    expect(parsePercent("x")).toBeNull();
    expect(minorToInput(123_450n)).toBe("1234.50");
    expect(minorToInput(500n)).toBe("5");
    expect(minorToInput(-5n)).toBe("-0.05");
  });
});
