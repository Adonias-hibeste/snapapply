import { describe, expect, it } from "vitest";
import { check } from "./checker.js";
import {
  VARIABLE_KEYS,
  budgetTemplate,
  docText,
  dealDocSchema,
  missingIn,
  resolve,
  timelineTemplate,
  variablesIn,
  type DealDoc,
} from "./document.js";
import { testDeal } from "./testDeal.js";
import type { Deal } from "./deal.js";

let n = 0;
const newId = () => `b${String(++n)}`;
const ctx = (deal: Deal = testDeal()) => ({ deal, result: check(deal) });

describe("deal documents", () => {
  it("fills every value from the deal", () => {
    const values = Object.fromEntries(VARIABLE_KEYS.map((k) => [k, resolve(k, ctx())]));
    expect(values).toEqual({
      "client.name": "Mara Ortiz",
      "client.company": "Harbor Clinics",
      "deal.subtotal": "$4,000.00",
      "deal.discount": "$0.00",
      "deal.tax": "$0.00",
      "deal.total": "$4,000.00",
      "deal.deposit": "$1,200.00",
      "deal.deposit_percent": "30%",
      "deal.balance": "$2,800.00",
      "project.start": "4 Jan 2027",
      "project.end": "7 Feb 2027",
      "project.deadline": "1 Mar 2027",
      "project.milestones": "2",
      "provider.name": null,
      "terms.governing_law": null,
      "terms.payment_days": "14 days",
      "terms.revision_rounds": "2 rounds",
      "terms.notice_days": "14 days",
      "terms.hourly_rate": null,
      "terms.retainer_hours": null,
      "terms.confidentiality_years": "2 years",
    });
  });

  it("reads contract terms in words", () => {
    const base = testDeal();
    const deal = testDeal({
      terms: {
        ...base.terms,
        providerName: "  Sam Lee ",
        paymentDays: 1,
        revisionRounds: 0,
        noticeDays: 30,
        confidentialityYears: 1,
        retainerHours: 20,
        hourlyRate: 12_050n,
      },
    });
    expect(resolve("provider.name", ctx(deal))).toBe("Sam Lee");
    expect(resolve("terms.payment_days", ctx(deal))).toBe("1 day");
    expect(resolve("terms.revision_rounds", ctx(deal))).toBe("no rounds");
    expect(resolve("terms.notice_days", ctx(deal))).toBe("30 days");
    expect(resolve("terms.confidentiality_years", ctx(deal))).toBe("1 year");
    expect(resolve("terms.retainer_hours", ctx(deal))).toBe("20 hours");
    expect(resolve("terms.hourly_rate", ctx(deal))).toBe("$120.50");
    expect(
      resolve(
        "terms.revision_rounds",
        ctx(testDeal({ terms: { ...base.terms, revisionRounds: 1 } })),
      ),
    ).toBe("1 round");
  });

  it("starts the project when the first milestone starts", () => {
    const deal = testDeal();
    deal.milestones = deal.milestones.map((m) => (m.id === "m1" ? { ...m, lagDays: 5 } : m));
    expect(resolve("project.start", ctx(deal))).toBe("9 Jan 2027");
    expect(resolve("project.start", ctx(testDeal({ milestones: [] })))).toBe("4 Jan 2027");
  });

  it("has no value where the deal has none, so the document asks for it", () => {
    const deal = testDeal({ client: { name: " ", company: null }, deadline: null, items: [] });
    const c = ctx(deal);
    expect(resolve("client.name", c)).toBeNull();
    expect(resolve("client.company", c)).toBeNull();
    expect(resolve("project.deadline", c)).toBeNull();
    expect(resolve("deal.deposit_percent", c)).toBeNull();
    const looped = testDeal();
    looped.milestones = looped.milestones.map((m) => ({
      ...m,
      dependsOn: [m.id === "m1" ? "m2" : "m1"],
    }));
    expect(resolve("project.end", ctx(looped))).toBeNull();
  });

  it("lists the variables a document uses and which are missing", () => {
    const doc = budgetTemplate(newId);
    expect(dealDocSchema.safeParse(doc).success).toBe(true);
    expect(dealDocSchema.safeParse(timelineTemplate(newId)).success).toBe(true);
    expect(variablesIn(doc)).toEqual([
      "client.company",
      "client.name",
      "deal.total",
      "deal.deposit",
    ]);
    const listed: DealDoc = {
      type: "doc",
      content: [
        {
          type: "bulletList",
          attrs: { id: "l" },
          content: [
            {
              type: "listItem",
              attrs: { id: "li" },
              content: [
                {
                  type: "paragraph",
                  attrs: { id: "p" },
                  content: [{ type: "variable", attrs: { key: "project.deadline" } }],
                },
              ],
            },
          ],
        },
      ],
    };
    expect(missingIn(listed, ctx(testDeal({ deadline: null })))).toEqual(["project.deadline"]);
    expect(missingIn(listed, ctx())).toEqual([]);
  });

  it("turns a document into text with its values filled", () => {
    const text = docText(
      budgetTemplate(newId),
      ctx(testDeal({ client: { name: "", company: "Harbor" } })),
    );
    expect(text).toContain(
      "Budget for Harbor\n\nPrepared for [ADD: Client name]. The total is $4,000.00.",
    );
    expect(text).toContain("[Price table]");
    const listed = {
      type: "doc" as const,
      content: [
        {
          type: "bulletList" as const,
          attrs: { id: "l" },
          content: [
            {
              type: "listItem" as const,
              attrs: { id: "i" },
              content: [
                {
                  type: "paragraph" as const,
                  attrs: { id: "p" },
                  content: [{ type: "text" as const, text: "A" }, { type: "hardBreak" as const }],
                },
              ],
            },
          ],
        },
      ],
    };
    expect(docText(listed, ctx())).toBe("- A");
  });

  it("refuses unknown variables and tables", () => {
    const bad = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          attrs: { id: "p" },
          content: [{ type: "variable", attrs: { key: "user.password" } }],
        },
      ],
    };
    expect(dealDocSchema.safeParse(bad).success).toBe(false);
    const table = {
      type: "doc",
      content: [{ type: "dataBlock", attrs: { id: "d", key: "secrets" } }],
    };
    expect(dealDocSchema.safeParse(table).success).toBe(false);
  });
});
