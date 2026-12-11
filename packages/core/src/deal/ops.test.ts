import { describe, expect, it } from "vitest";
import { clausesIn, contractTemplate } from "./contract.js";
import { budgetTemplate, type ClauseBlock, type DealDoc } from "./document.js";
import {
  applyOps,
  blocksFromText,
  clauseText,
  dealOpSchema,
  type DealOp,
  type DealState,
} from "./ops.js";
import { nth, testDeal } from "./testDeal.js";

const ids = () => {
  let n = 0;
  return () => `n${String(n++)}`;
};

function state(): DealState {
  return {
    deal: testDeal(),
    docs: {
      budget: budgetTemplate(ids()),
      contract: contractTemplate("fixed_price", ids()),
    },
  };
}

const op = (o: Record<string, unknown>): DealOp => dealOpSchema.parse({ reason: null, ...o });
const clause = (doc: DealDoc | undefined, key: string) =>
  doc?.content.find((b): b is ClauseBlock => b.type === "clause" && b.attrs.key === key);

describe("applyOps: prices", () => {
  it("adds, changes and removes rows, converting major units once", () => {
    const r = applyOps(
      state(),
      [
        op({
          op: "add_item",
          id: "x1",
          label: "Hosting setup",
          quantity: 1.5,
          unitPrice: 120.5,
          optional: false,
        }),
        op({ op: "update_item", id: "i1", label: null, quantity: null, unitPrice: 3500 }),
        op({ op: "remove_item", id: "a1" }),
      ],
      ids(),
    );
    expect(r.skipped).toEqual([]);
    const added = r.state.deal.items.find((i) => i.id === "x1");
    expect(added).toMatchObject({ quantityMilli: 1500, unitPrice: 12_050n, selected: true });
    expect(r.state.deal.items.find((i) => i.id === "i1")?.unitPrice).toBe(350_000n);
    expect(r.state.deal.items.some((i) => i.id === "a1")).toBe(false);
    expect(nth(r.changes, 1)).toMatchObject({
      before: "Booking app · 1 × $3,000.00",
      after: "Booking app · 1 × $3,500.00",
      weakens: null,
    });
    // Removing an add-on that wasn't picked costs nothing.
    expect(nth(r.changes, 2).weakens).toBeNull();
  });

  it("flags anything that lowers the total", () => {
    const r = applyOps(
      state(),
      [
        op({ op: "update_item", id: "i1", label: null, quantity: null, unitPrice: 1000 }),
        op({ op: "remove_item", id: "i2" }),
        op({ op: "set_discount", percent: 10 }),
      ],
      ids(),
    );
    expect(r.changes.map((c) => c.weakens)).toEqual([
      "Lowers the price",
      "Lowers the price",
      "Lowers the price",
    ]);
  });

  it("doesn't flag a row replaced by others costing as much or more", () => {
    const r = applyOps(
      state(),
      [
        op({ op: "remove_item", id: "i1" }),
        op({
          op: "add_item",
          id: "x",
          label: "Booking app v2",
          quantity: 1,
          unitPrice: 3200,
          optional: false,
        }),
      ],
      ids(),
    );
    expect(r.changes.map((c) => c.weakens)).toEqual([null, null]);
  });

  it("gives a new id when the model reuses one", () => {
    const r = applyOps(
      state(),
      [op({ op: "add_item", id: "i1", label: "Copy", quantity: 1, unitPrice: 1, optional: true })],
      ids(),
    );
    expect(r.state.deal.items.filter((i) => i.id === "i1")).toHaveLength(1);
    expect(r.state.deal.items.at(-1)).toMatchObject({
      label: "Copy",
      optional: true,
      selected: false,
    });
  });

  it("skips a change to a row that is gone and keeps the rest", () => {
    const r = applyOps(
      state(),
      [
        op({ op: "remove_item", id: "nope" }),
        op({ op: "update_item", id: "nope", label: "x", quantity: null, unitPrice: null }),
        op({ op: "set_discount", percent: null }),
      ],
      ids(),
    );
    expect(r.skipped.map((s) => s.index)).toEqual([0, 1]);
    expect(nth(r.changes, 0).index).toBe(2);
  });
});

describe("applyOps: payments and timeline", () => {
  it("replaces the schedule and checks it adds up", () => {
    const ok = applyOps(
      state(),
      [
        op({
          op: "set_schedule",
          steps: [
            { label: "Deposit", percent: 50, due: "signing", milestoneId: null, date: null },
            { label: "Launch", percent: 50, due: "milestone", milestoneId: "m2", date: null },
          ],
        }),
      ],
      ids(),
    );
    expect(ok.state.deal.schedule.map((p) => p.bp)).toEqual([5000, 5000]);
    expect(nth(ok.changes, 0)).toMatchObject({
      before: "30% on signing, 40% at Beta, 30% at Launch",
      after: "50% on signing, 50% at Launch",
      weakens: null,
    });

    const bad = applyOps(
      state(),
      [
        op({
          op: "set_schedule",
          steps: [{ label: "All", percent: 90, due: "signing", milestoneId: null, date: null }],
        }),
        op({
          op: "set_schedule",
          steps: [{ label: "All", percent: 100, due: "milestone", milestoneId: "zz", date: null }],
        }),
        op({
          op: "set_schedule",
          steps: [{ label: "All", percent: 100, due: "date", milestoneId: null, date: null }],
        }),
      ],
      ids(),
    );
    expect(bad.skipped.map((s) => s.reason)).toEqual([
      "The payments add up to 90%, not 100%.",
      "A payment is due on a milestone that doesn't exist.",
      "A payment is due on a date that isn't given.",
    ]);
  });

  it("flags less up front, a lower deposit and no deposit", () => {
    const r = applyOps(
      state(),
      [
        op({
          op: "set_schedule",
          steps: [
            { label: "Start", percent: 10, due: "signing", milestoneId: null, date: null },
            { label: "End", percent: 90, due: "date", milestoneId: null, date: "2027-02-01" },
          ],
        }),
        op({ op: "set_deposit", percent: 10 }),
        op({ op: "set_deposit", percent: 0 }),
        op({ op: "set_deposit", percent: 40 }),
      ],
      ids(),
    );
    expect(r.changes.map((c) => c.weakens)).toEqual([
      "Less is paid up front",
      "Lowers the deposit",
      "Removes the deposit",
      null,
    ]);
    expect(nth(r.changes, 1)).toMatchObject({ before: "30%", after: "10%" });
  });

  it("adds a milestone in between and keeps the order", () => {
    const r = applyOps(
      state(),
      [
        op({
          op: "add_milestone",
          id: "mx",
          title: "QA",
          durationDays: 5,
          reviewDays: 1,
          after: "m1",
        }),
      ],
      ids(),
    );
    const ms = r.state.deal.milestones;
    expect(ms.map((m) => m.id)).toEqual(["m1", "mx", "m2"]);
    expect(ms.find((m) => m.id === "mx")?.dependsOn).toEqual(["m1"]);
    expect(ms.find((m) => m.id === "m2")?.dependsOn).toEqual(["mx"]);

    const last = applyOps(
      state(),
      [
        op({
          op: "add_milestone",
          id: "m1",
          title: "Support",
          durationDays: 30,
          reviewDays: 0,
          after: null,
        }),
      ],
      ids(),
    );
    expect(last.state.deal.milestones.at(-1)).toMatchObject({
      title: "Support",
      dependsOn: ["m2"],
    });
    expect(last.state.deal.milestones.at(-1)?.id).not.toBe("m1");
  });

  it("changes and removes milestones and the deadline", () => {
    const r = applyOps(
      state(),
      [
        op({ op: "update_milestone", id: "m1", title: null, durationDays: 25, reviewDays: null }),
        op({ op: "remove_milestone", id: "m2" }),
        op({ op: "set_deadline", date: "2027-04-01" }),
        op({ op: "set_deadline", date: "2026-01-01" }),
        op({
          op: "update_milestone",
          id: "gone",
          title: "x",
          durationDays: null,
          reviewDays: null,
        }),
        op({
          op: "add_milestone",
          id: "z",
          title: "x",
          durationDays: 1,
          reviewDays: 0,
          after: "gone",
        }),
      ],
      ids(),
    );
    expect(nth(r.changes, 0)).toMatchObject({
      before: "Beta · 20 days, 3 review days",
      after: "Beta · 25 days, 3 review days",
    });
    expect(r.state.deal.milestones.map((m) => m.id)).toEqual(["m1"]);
    expect(r.state.deal.deadline).toBe("2027-04-01");
    expect(r.skipped.map((s) => s.index)).toEqual([3, 4, 5]);
  });
});

describe("applyOps: contract", () => {
  it("changes terms, always for review, flagging the ones that give ground", () => {
    const r = applyOps(
      state(),
      [
        op({
          op: "set_terms",
          paymentDays: 30,
          revisionRounds: 3,
          noticeDays: null,
          confidentialityYears: null,
          hourlyRate: 90,
          retainerHours: 10,
          governingLaw: "Ontario",
        }),
        op({
          op: "set_terms",
          paymentDays: 7,
          revisionRounds: null,
          noticeDays: 30,
          confidentialityYears: 3,
          hourlyRate: 80,
          retainerHours: null,
          governingLaw: null,
        }),
      ],
      ids(),
    );
    expect(r.state.deal.terms).toMatchObject({
      paymentDays: 7,
      hourlyRate: 8000n,
      governingLaw: "Ontario",
    });
    expect(nth(r.changes, 0)).toMatchObject({
      review: true,
      before: "Pay within 14 days\n2 rounds of changes",
      after:
        "Pay within 30 days\n3 rounds of changes\n$90.00 an hour\n10 hours a month\nLaw of Ontario",
      weakens: "The client pays later; More free rounds of changes",
    });
    expect(nth(r.changes, 1).weakens).toBe("Lowers your rate");
  });

  it("turns clauses on and off and flags protection removed", () => {
    const r = applyOps(
      state(),
      [
        op({ op: "toggle_clause", key: "liability", on: false }),
        op({ op: "toggle_clause", key: "non_solicit", on: true }),
        op({ op: "toggle_clause", key: "non_solicit", on: true }),
      ],
      ids(),
    );
    const on = clausesIn(r.state.docs.contract as DealDoc);
    expect(on.has("liability")).toBe(false);
    expect(on.has("non_solicit")).toBe(true);
    expect(nth(r.changes, 0)).toMatchObject({
      review: true,
      weakens: "Removes your liability cap",
      after: "",
    });
    expect(nth(r.changes, 1).after).toContain("neither side hires");
    expect(nth(r.changes, 1).weakens).toBeNull();
    expect(nth(r.skipped, 0).reason).toBe("That clause is already like this.");
  });

  it("rewrites a clause with values and keeps its heading and table", () => {
    const r = applyOps(
      state(),
      [
        op({
          op: "edit_clause",
          key: "payment",
          text: "The client pays within {{terms.payment_days}} of each invoice.\n\n- By bank transfer\n- In {{client.name}}'s currency",
        }),
      ],
      ids(),
    );
    const c = clause(r.state.docs.contract, "payment");
    expect(c?.content[0]?.type).toBe("heading");
    expect(c?.content.map((b) => b.type)).toEqual([
      "heading",
      "paragraph",
      "bulletList",
      "dataBlock",
    ]);
    expect(nth(r.changes, 0)).toMatchObject({
      review: true,
      weakens: "Changes a clause that protects you",
    });
    expect(nth(r.changes, 0).after).toBe(
      "The client pays within {{terms.payment_days}} of each invoice.\n\n- By bank transfer\n- In {{client.name}}'s currency\n\n{{table:payment_schedule}}",
    );
  });

  it("refuses unknown values, missing clauses and no contract", () => {
    const s = state();
    const r = applyOps(
      s,
      [
        op({ op: "edit_clause", key: "scope", text: "Paid {{deal.secret}}." }),
        op({ op: "edit_clause", key: "nda_term", text: "Two years." }),
        op({ op: "edit_clause", key: "scope", text: "{{table:invoice}}" }),
      ],
      ids(),
    );
    expect(r.skipped.map((x) => x.reason)).toEqual([
      "It uses a value that doesn't exist: {{deal.secret}}",
      "That clause isn't in the contract.",
      "It uses a table that doesn't exist.",
    ]);
    const none = applyOps(
      { ...s, docs: {} },
      [op({ op: "toggle_clause", key: "scope", on: false })],
      ids(),
    );
    expect(nth(none.skipped, 0).reason).toBe("There is no contract yet.");
  });

  it("skips a rewrite that changes nothing", () => {
    const s = state();
    const text = clauseText(clause(s.docs.contract, "entire") as ClauseBlock);
    const r = applyOps(s, [op({ op: "edit_clause", key: "entire", text })], ids());
    expect(nth(r.skipped, 0).reason).toBe("The text is the same.");
  });
});

describe("applyOps: text", () => {
  it("rewrites one paragraph by id, in a document or inside a clause", () => {
    const s = state();
    const para = s.docs.budget?.content.find((b) => b.type === "paragraph");
    const inClause = clause(s.docs.contract, "liability")?.content[1];
    const r = applyOps(
      s,
      [
        op({
          op: "replace_text",
          doc: "budget",
          blockId: para?.attrs.id,
          text: "For {{client.name}}: {{deal.total}} in all.",
        }),
        op({ op: "replace_text", doc: "contract", blockId: inClause?.attrs.id, text: "No cap." }),
        op({ op: "replace_text", doc: "timeline", blockId: "x", text: "Hi" }),
        op({ op: "replace_text", doc: "budget", blockId: "missing", text: "Hi" }),
      ],
      ids(),
    );
    expect(nth(r.changes, 0)).toMatchObject({
      area: "text",
      review: false,
      before: "Prepared for {{client.name}}. The total is {{deal.total}}.",
      after: "For {{client.name}}: {{deal.total}} in all.",
    });
    expect(nth(r.changes, 1)).toMatchObject({
      area: "contract",
      review: true,
      weakens: "Changes a clause that protects you",
    });
    expect(r.skipped.map((x) => x.reason)).toEqual([
      "That document doesn't exist yet.",
      "That paragraph no longer exists.",
    ]);
  });

  it("keeps the input untouched", () => {
    const s = state();
    const before = JSON.stringify(s, (_, v: unknown) => (typeof v === "bigint" ? v.toString() : v));
    applyOps(
      s,
      [
        op({ op: "set_discount", percent: 5 }),
        op({ op: "toggle_clause", key: "scope", on: false }),
      ],
      ids(),
    );
    expect(JSON.stringify(s, (_, v: unknown) => (typeof v === "bigint" ? v.toString() : v))).toBe(
      before,
    );
  });

  it("turns text into blocks", () => {
    const blocks = blocksFromText("One\nline two\n\n* a\n* b\n\n{{table:budget_table}}", ids());
    expect(blocks.map((b) => b.type)).toEqual(["paragraph", "bulletList", "dataBlock"]);
    expect(nth(blocks, 0)).toMatchObject({
      content: [
        { type: "text", text: "One" },
        { type: "hardBreak" },
        { type: "text", text: "line two" },
      ],
    });
  });
});
