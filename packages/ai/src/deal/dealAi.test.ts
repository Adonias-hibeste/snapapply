import { beforeEach, describe, expect, it } from "vitest";
import { check } from "@applyvue/core/deal/checker";
import { clausesIn, contractTemplate } from "@applyvue/core/deal/contract";
import { budgetTemplate } from "@applyvue/core/deal/document";
import { applyOps, type DealState } from "@applyvue/core/deal/ops";
import { testDeal } from "@applyvue/core/deal/testDeal";
import { toStrictJsonSchema } from "../openrouter.js";
import type { AiProvider } from "../provider.js";
import {
  clauseOutput,
  dealContext,
  dealEditOutput,
  dealEditSystem,
  dealPackEdit,
  draftDealPack,
  draftOutput,
  draftNote,
  draftToOps,
  suggestClauses,
  withDepositSchedule,
} from "./dealAi.js";
import { StandInDealAi } from "./standIn.js";

const ids = () => {
  let n = 0;
  return () => `n${String(n++)}`;
};
const state = (): DealState => ({
  deal: testDeal(),
  docs: { budget: budgetTemplate(ids()), contract: contractTemplate("fixed_price", ids()) },
});
const deps = { provider: new StandInDealAi(), model: "stand-in", banned: ["leverage"] };

describe("dealContext", () => {
  it("shows ids, major units, percentages and document paragraphs", () => {
    const text = dealContext(state());
    expect(text).toContain('"id":"i1","label":"Booking app","quantity":1,"unitPrice":3000');
    expect(text).toContain('"deposit":{"percent":30}');
    expect(text).toContain('"due":"milestone m1"');
    expect(text).toMatch(/\[n\d+\] Prepared for \{\{client\.name\}\}/);
    expect(text).toContain("[clause liability]");
    expect(dealContext(state(), false)).not.toContain("budget document");
  });

  it("never sends the payment instructions (bank details) to the model", () => {
    const s = state();
    const text = dealContext({
      ...s,
      deal: { ...s.deal, payment: { instructions: "IBAN XX00 1234" } },
    });
    expect(text).not.toContain("IBAN");
    expect(text).not.toContain("instructions");
  });
});

describe("prompts", () => {
  it("carry the rules and the banned phrases, without em dashes", () => {
    const system = dealEditSystem(["leverage"]);
    expect(system).toContain("leverage");
    expect(system).toContain("Never invent facts");
    expect(system).not.toMatch(/[—–]/);
  });

  it("convert to strict JSON schemas", () => {
    for (const s of [dealEditOutput, clauseOutput, draftOutput]) {
      expect(() => toStrictJsonSchema(s)).not.toThrow();
    }
  });
});

describe("dealPackEdit with the stand-in", () => {
  it("changes deposit, schedule, terms and clauses across documents", async () => {
    const s = state();
    const r = await dealPackEdit(
      deps,
      s,
      "Deposit 40% and payment within 30 days. Remove the liability clause and add the hiring each other's people clause",
    );
    expect(r.ops.map((o) => o.op)).toEqual([
      "set_deposit",
      "set_schedule",
      "set_terms",
      "toggle_clause",
      "toggle_clause",
    ]);
    const applied = applyOps(s, r.ops, ids());
    expect(applied.skipped).toEqual([]);
    expect(check(applied.state.deal).ok).toBe(true);
    expect(applied.state.deal.terms.paymentDays).toBe(30);
    const on = clausesIn(applied.state.docs.contract ?? { type: "doc", content: [] });
    expect(on.has("liability")).toBe(false);
    expect(applied.changes.find((c) => /liability/i.test(c.title))?.weakens).toBe(
      "Removes your liability cap",
    );
  });

  it("adds a priced row and says when it understood nothing", async () => {
    const r = await dealPackEdit(deps, state(), "add an add-on: hosting setup for $250");
    expect(r.ops).toEqual([
      expect.objectContaining({
        op: "add_item",
        label: "hosting setup",
        unitPrice: 250,
        optional: true,
      }),
    ]);
    const none = await dealPackEdit(deps, state(), "make it sound nicer");
    expect(none.ops).toEqual([]);
    expect(none.note).toContain("only understands");
  });

  it("cleans dashes out of the note", async () => {
    const provider: AiProvider = {
      generateStructured: (req) =>
        Promise.resolve({
          data: req.schema.parse({ note: "Done — deposit raised", ops: [] }),
          model: "m",
          usage: { inputTokens: 1, outputTokens: 1, costUsd: 0 },
          latencyMs: 1,
        }),
    };
    const r = await dealPackEdit({ ...deps, provider }, state(), "x");
    expect(r.note).toBe("Done, deposit raised");
  });
});

describe("suggestClauses", () => {
  it("suggests only clauses not already in that state, once each", async () => {
    const s = state();
    const r = await suggestClauses(
      deps,
      s,
      "Ongoing work at $40 per hour with patient records. You'll join our team of developers.",
    );
    const keys = r.ops.map((o) => (o.op === "toggle_clause" ? o.key : ""));
    expect(keys).toEqual(expect.arrayContaining(["hourly", "retainer", "non_solicit"]));
    expect(new Set(keys).size).toBe(keys.length);
    // The fixed price contract already has these.
    expect(keys).not.toContain("liability");
    expect(keys).not.toContain("confidentiality");
    expect(r.ops.every((o) => o.reason)).toBe(true);
  });
});

describe("withDepositSchedule", () => {
  it("replaces a schedule that doesn't add up and keeps later proportions", () => {
    const deal = testDeal();
    const ops = withDepositSchedule(deal, [
      { op: "set_deposit", percent: 50, reason: null },
      {
        op: "set_schedule",
        steps: [{ label: "Deposit", percent: 50, due: "signing", milestoneId: null, date: null }],
        reason: null,
      },
    ]);
    const applied = applyOps({ deal, docs: {} }, ops, ids());
    expect(applied.skipped).toEqual([]);
    // 40 and 30 of the later 70 become 28.57 and 21.43 of the remaining 50.
    expect(applied.state.deal.schedule.map((p) => p.bp)).toEqual([5000, 2857, 2143]);
    expect(check(applied.state.deal).ok).toBe(true);
  });

  it("leaves ops alone without a deposit change or later payments", () => {
    const ops = [{ op: "set_discount" as const, percent: 5, reason: null }];
    expect(withDepositSchedule(testDeal(), ops)).toBe(ops);
    const dep = [{ op: "set_deposit" as const, percent: 40, reason: null }];
    expect(withDepositSchedule(testDeal({ schedule: [], milestones: [] }), dep)).toBe(dep);
    // No later payments but milestones: the rest is paid per milestone.
    const spread = withDepositSchedule(testDeal({ schedule: [] }), dep);
    expect(spread.map((o) => o.op)).toEqual(["set_deposit", "set_schedule"]);
  });
});

describe("suggestClauses keeps to the contract's kind", () => {
  it("drops service clauses for an NDA and NDA clauses for a service contract", async () => {
    const provider: AiProvider = {
      generateStructured: (req) =>
        Promise.resolve({
          data: req.schema.parse({
            note: "I turned on everything",
            suggestions: [
              { key: "payment", on: true, reason: "a" },
              { key: "nda_return", on: false, reason: "b" },
              { key: "governing_law", on: true, reason: "c" },
            ],
          }),
          model: "m",
          usage: { inputTokens: 1, outputTokens: 1, costUsd: 0 },
          latencyMs: 1,
        }),
    };
    const nda = state();
    nda.docs.contract = contractTemplate("mutual_nda", ids());
    const r = await suggestClauses({ ...deps, provider }, nda, "job");
    expect(r.ops.map((o) => (o.op === "toggle_clause" ? o.key : ""))).toEqual(["nda_return"]);
    expect(r.note).toBe("1 clause to look at for this job, each with the reason.");
    const service = await suggestClauses({ ...deps, provider }, state(), "job");
    expect(service.ops.map((o) => (o.op === "toggle_clause" ? o.key : ""))).toEqual([]);
  });
});

describe("suggestClauses for an NDA", () => {
  it("suggests only confidentiality agreement clauses", async () => {
    const s = state();
    s.docs.contract = contractTemplate("mutual_nda", ids());
    const r = await suggestClauses(deps, s, "Hourly work with our team on patient data");
    expect(r.ops.every((o) => o.op === "toggle_clause" && o.key.startsWith("nda_"))).toBe(true);
  });
});

describe("draftDealPack", () => {
  // One id source for drafting and applying, as in the app, so ids never collide.
  let one = ids();
  beforeEach(() => {
    one = ids();
  });
  const draft = {
    note: "",
    items: [
      { label: "Design", hours: 10, optional: false },
      { label: "Build", hours: 30, optional: false },
      { label: "Dark mode", hours: 5, optional: true },
    ],
    milestones: [
      { title: "Design", durationDays: 7, reviewDays: 2 },
      { title: "Build", durationDays: 14, reviewDays: 3 },
      { title: "Launch", durationDays: 3, reviewDays: 1 },
    ],
  };

  it("prices hours at the rate and keeps the deposit", () => {
    const s = state();
    const r = applyOps(s, draftToOps(s, draft, 8000n, one), one);
    expect(r.skipped).toEqual([]);
    expect(r.state.deal.items.map((i) => [i.label, i.unitPrice, i.optional])).toEqual([
      ["Design", 80_000n, false],
      ["Build", 240_000n, false],
      ["Dark mode", 40_000n, true],
    ]);
    expect(r.state.deal.milestones.map((m) => m.title)).toEqual(["Design", "Build", "Launch"]);
    expect(r.state.deal.schedule.map((p) => p.bp)).toEqual([3000, 2333, 2333, 2334]);
    expect(check(r.state.deal).ok).toBe(true);
  });

  it("shares out the budget by effort when there is no rate", () => {
    const s = state();
    // The test deal's required rows add up to $4,000.
    const r = applyOps(s, draftToOps(s, draft, null, one), one);
    expect(r.state.deal.items.map((i) => i.unitPrice)).toEqual([100_000n, 300_000n, 50_000n]);
  });

  it("leaves prices at zero with no rate and no budget, and works without a deposit", () => {
    const s = state();
    s.deal = { ...s.deal, items: [], schedule: [], deposit: null };
    const r = applyOps(s, draftToOps(s, draft, null, one), one);
    expect(r.state.deal.items.every((i) => i.unitPrice === 0n)).toBe(true);
    expect(r.state.deal.schedule.map((p) => p.bp)).toEqual([3333, 3333, 3334]);
  });

  it("writes its own note from the draft and doesn't show the model the old rows", async () => {
    expect(draftNote(draft)).toBe(
      "A first scope from the job post: 2 price rows (about 40 hours), 1 add-on and 3 milestones. Check the hours before you send it.",
    );
    let seen = "";
    const provider: AiProvider = {
      generateStructured: (req) => {
        seen = req.text;
        return Promise.resolve({
          data: req.schema.parse(draft),
          model: "m",
          usage: { inputTokens: 1, outputTokens: 1, costUsd: 0 },
          latencyMs: 1,
        });
      },
    };
    const r = await draftDealPack({ ...deps, provider }, state(), "Build it", null, one);
    expect(seen).not.toContain("Booking app");
    expect(r.note).toContain("2 price rows");
  });

  it("drafts from bullet points with the stand-in", async () => {
    const s = state();
    const r = await draftDealPack(
      deps,
      s,
      "We need:\n- Booking screen\n- Admin panel\n- Stripe payments",
      5000n,
      one,
    );
    const applied = applyOps(s, r.ops, one);
    expect(applied.state.deal.items.map((i) => i.label)).toEqual([
      "Booking screen",
      "Admin panel",
      "Stripe payments",
    ]);
    expect(check(applied.state.deal).ok).toBe(true);
  });
});
