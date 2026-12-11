import { describe, expect, it } from "vitest";
import { check } from "./checker.js";
import { nth, testDeal } from "./testDeal.js";

const codes = (deal: Parameters<typeof check>[0]) => check(deal).issues.map((i) => i.code);

describe("check", () => {
  it("passes a consistent deal and works out every payment", () => {
    const r = check(testDeal());
    expect(r.ok).toBe(true);
    expect(r.issues).toEqual([]);
    expect(r.payments.map((p) => p.amount.amount)).toEqual([120_000n, 160_000n, 120_000n]);
    expect(r.end).toBe("2027-02-07");
  });

  it("blocks a schedule that doesn't add up to 100% or points at a missing milestone", () => {
    const deal = testDeal();
    deal.schedule[2] = {
      ...nth(deal.schedule, 2),
      bp: 2000,
      due: { kind: "on_milestone", milestoneId: "nope" },
    };
    const r = check(deal);
    expect(r.ok).toBe(false);
    expect(r.issues.map((i) => i.code)).toEqual(["schedule_not_full", "unknown_milestone"]);
    expect(r.issues[0]?.message).toBe("The payment steps add up to 90%, not 100%.");
    expect(codes(testDeal({ schedule: [] }))).toContain("empty_schedule");
  });

  it("blocks a deposit that the payment on signing doesn't match", () => {
    const deal = testDeal({ deposit: { kind: "amount", amount: 100_000n } });
    const r = check(deal);
    expect(r.issues[0]).toMatchObject({ code: "deposit_mismatch", ids: ["p1"] });
    expect(r.issues[0]?.message).toBe("The deposit is $1,000.00, but $1,200.00 is due on signing.");
    const noStep = testDeal({
      schedule: [
        { id: "p1", label: "All", bp: 10_000, due: { kind: "on_milestone", milestoneId: "m2" } },
      ],
    });
    expect(codes(noStep)).toEqual(["no_deposit_step"]);
  });

  it("flags duplicate ids, empty names and a deal with only add-ons", () => {
    const deal = testDeal();
    deal.items = [{ ...nth(deal.items, 2), id: "m1", label: " " }];
    expect(codes(deal)).toEqual(
      expect.arrayContaining(["duplicate_id", "empty_label", "no_items"]),
    );
  });

  it("checks dates: loops, unknown dependencies, payments before the start, the deadline", () => {
    const deal = testDeal({ deadline: "2027-02-01" });
    deal.milestones[0] = { ...nth(deal.milestones, 0), dependsOn: ["m2"] };
    deal.milestones.push({
      id: "m3",
      title: "Extra",
      durationDays: 1,
      reviewDays: 0,
      lagDays: 0,
      dependsOn: ["zz"],
    });
    deal.schedule[2] = { ...nth(deal.schedule, 2), due: { kind: "on_date", date: "2026-12-01" } };
    expect(codes(deal)).toEqual(
      expect.arrayContaining(["dependency_cycle", "unknown_dependency", "date_before_start"]),
    );
    expect(codes(testDeal({ deadline: "2027-02-01" }))).toEqual(["past_deadline"]);
    expect(check(testDeal({ deadline: "2027-02-01" })).ok).toBe(true);
  });

  it("warns about a discount that takes everything and paying it all upfront", () => {
    expect(codes(testDeal({ discount: { kind: "percent", bp: 10_000 }, deposit: null }))).toEqual([
      "discount_whole",
    ]);
    const upfront = testDeal({
      deposit: null,
      schedule: [{ id: "p1", label: "All", bp: 10_000, due: { kind: "on_signing" } }],
    });
    expect(codes(upfront)).toEqual(["payment_before_work"]);
  });

  it("warns when money is due on signing but the client isn't told how to pay", () => {
    const deal = testDeal();
    const none = { ...deal, payment: { instructions: "  " } };
    expect(codes(none)).toEqual(["no_payment_instructions"]);
    expect(check(none).ok).toBe(true);
    const nothingUpfront = {
      ...none,
      deposit: null,
      schedule: deal.schedule.filter((p) => p.due.kind !== "on_signing"),
    };
    expect(codes(nothingUpfront)).not.toContain("no_payment_instructions");
  });
});
