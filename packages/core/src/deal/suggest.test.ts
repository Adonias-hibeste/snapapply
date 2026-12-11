import { describe, expect, it } from "vitest";
import { check } from "./checker.js";
import { clausesIn, contractTemplate, toggleClause } from "./contract.js";
import type { Deal } from "./deal.js";
import { applyOps, type DealState } from "./ops.js";
import { depositSchedule, suggestions } from "./suggest.js";
import { nth, testDeal } from "./testDeal.js";

const ids = () => {
  let n = 0;
  return () => `s${String(n++)}`;
};
const state = (overrides: Partial<Deal> = {}, contract = true): DealState => ({
  deal: testDeal(overrides),
  docs: contract ? { contract: contractTemplate("fixed_price", ids()) } : {},
});
const idsOf = (s: DealState) => suggestions(s).map((x) => x.id);
/** Applies a suggestion's fix and returns the new state. */
const fix = (s: DealState, id: string) => {
  const found = suggestions(s).find((x) => x.id === id);
  if (!found) throw new Error(`no ${id}`);
  const r = applyOps(s, found.ops, ids());
  expect(r.skipped).toEqual([]);
  return r.state;
};

describe("suggestions", () => {
  it("has nothing to say about a sound deal", () => {
    expect(idsOf(state())).toEqual([]);
  });

  it("asks for a deposit when there is none, and the fix passes the checker", () => {
    const s = state({
      deposit: null,
      schedule: [
        { id: "p1", label: "Beta", bp: 5000, due: { kind: "on_milestone", milestoneId: "m1" } },
        { id: "p2", label: "Launch", bp: 5000, due: { kind: "on_milestone", milestoneId: "m2" } },
      ],
    });
    expect(idsOf(s)).toEqual(["deposit_none"]);
    const next = fix(s, "deposit_none");
    expect(next.deal.schedule.map((p) => p.bp)).toEqual([3000, 3500, 3500]);
    expect(check(next.deal).ok).toBe(true);
    expect(idsOf(next)).toEqual([]);
  });

  it("raises a small deposit", () => {
    const s = state({
      deposit: { kind: "percent", bp: 1000 },
      schedule: [
        { id: "p1", label: "Deposit", bp: 1000, due: { kind: "on_signing" } },
        { id: "p2", label: "Beta", bp: 4500, due: { kind: "on_milestone", milestoneId: "m1" } },
        { id: "p3", label: "Launch", bp: 4500, due: { kind: "on_milestone", milestoneId: "m2" } },
      ],
    });
    const found = nth(suggestions(s), 0);
    expect(found.id).toBe("deposit_low");
    expect(found.detail).toContain("10%");
    const next = fix(s, "deposit_low");
    expect(next.deal.schedule.map((p) => p.bp)).toEqual([2500, 3750, 3750]);
    expect(check(next.deal).ok).toBe(true);
  });

  it("spreads a schedule that pays mostly at the end, keeping the deposit", () => {
    const s = state({
      schedule: [
        { id: "p1", label: "Deposit", bp: 3000, due: { kind: "on_signing" } },
        { id: "p2", label: "Launch", bp: 7000, due: { kind: "on_milestone", milestoneId: "m2" } },
      ],
    });
    expect(idsOf(s)).toEqual(["back_loaded"]);
    const next = fix(s, "back_loaded");
    expect(next.deal.schedule.map((p) => [p.label, p.bp])).toEqual([
      ["Deposit", 3000],
      ["Beta", 3500],
      ["Launch", 3500],
    ]);
    expect(check(next.deal).ok).toBe(true);
  });

  it("adds review days where there are none", () => {
    const s = state({
      milestones: [
        { id: "m1", title: "Beta", durationDays: 20, reviewDays: 0, lagDays: 0, dependsOn: [] },
        {
          id: "m2",
          title: "Launch",
          durationDays: 10,
          reviewDays: 2,
          lagDays: 0,
          dependsOn: ["m1"],
        },
      ],
    });
    expect(nth(suggestions(s), 0).detail).toContain("1 milestone has");
    expect(fix(s, "no_review_days").deal.milestones.map((m) => m.reviewDays)).toEqual([2, 2]);
  });

  it("suggests missing protective clauses and slow payment terms, for review", () => {
    const base = state();
    let contract = base.docs.contract ?? { type: "doc" as const, content: [] };
    for (const k of ["liability", "termination"] as const)
      contract = toggleClause(contract, k, false, ids());
    const s: DealState = {
      deal: { ...base.deal, terms: { ...base.deal.terms, paymentDays: 45 } },
      docs: { contract },
    };
    const found = suggestions(s);
    expect(found.map((x) => x.id)).toEqual([
      "slow_payment",
      "clause_liability",
      "clause_termination",
    ]);
    expect(found.every((x) => x.review)).toBe(true);
    const next = fix(s, "clause_liability");
    expect(clausesIn(next.docs.contract ?? contract).has("liability")).toBe(true);
    expect(fix(s, "slow_payment").deal.terms.paymentDays).toBe(14);
  });

  it("only suggests paid change requests when rounds are limited", () => {
    const base = state();
    const withRounds = toggleClause(
      base.docs.contract ?? { type: "doc", content: [] },
      "change_requests",
      false,
      ids(),
    );
    expect(idsOf({ ...base, docs: { contract: withRounds } })).toEqual(["clause_change_requests"]);
    const noRounds = toggleClause(withRounds, "revisions", false, ids());
    expect(idsOf({ ...base, docs: { contract: noRounds } })).toEqual([]);
  });

  it("keeps to NDA clauses for an NDA", () => {
    const nda = toggleClause(contractTemplate("mutual_nda", ids()), "nda_return", false, ids());
    expect(
      idsOf({
        deal: testDeal({ terms: { ...testDeal().terms, paymentDays: 60 } }),
        docs: { contract: nda },
      }),
    ).toEqual(["clause_nda_return"]);
  });

  it("hides what the user dismissed", () => {
    expect(idsOf(state({ deposit: null, dismissed: ["deposit_none"] }))).not.toContain(
      "deposit_none",
    );
  });

  it("can't build a deposit schedule with no payments and no milestones", () => {
    const d = testDeal({ deposit: null, schedule: [], milestones: [] });
    expect(depositSchedule(d, 30)).toBeNull();
    expect(depositSchedule(d, 0)).toBeNull();
    expect(idsOf({ deal: d, docs: {} })).toEqual([]);
    // With milestones but no payments, it pays per milestone.
    const m = depositSchedule(testDeal({ deposit: null, schedule: [] }), 40);
    expect(m?.op === "set_schedule" && m.steps.map((x) => x.percent)).toEqual([40, 30, 30]);
  });
});
