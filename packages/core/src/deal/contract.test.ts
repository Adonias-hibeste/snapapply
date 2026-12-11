import { describe, expect, it } from "vitest";
import { check } from "./checker.js";
import {
  CLAUSES,
  CONTRACT_TEMPLATES,
  TEMPLATES,
  clauseBlock,
  clauseEdited,
  clausesIn,
  contractTemplate,
  resetClause,
  toggleClause,
} from "./contract.js";
import { CLAUSE_KEYS, dealDocSchema, docText, missingIn, type DealDoc } from "./document.js";
import { renderBody } from "./render.js";
import { nth, testDeal } from "./testDeal.js";

const ids = () => {
  let n = 0;
  return () => `b${String(n++)}`;
};
const keys = (doc: DealDoc) =>
  doc.content.flatMap((b) => (b.type === "clause" ? [b.attrs.key] : []));

describe("templates", () => {
  it.each(CONTRACT_TEMPLATES)("%s is a valid document with its clauses in order", (t) => {
    const doc = contractTemplate(t, ids());
    expect(dealDocSchema.safeParse(doc).success).toBe(true);
    expect(keys(doc)).toEqual(TEMPLATES[t].clauses);
    const order = keys(doc).map((k) => CLAUSE_KEYS.indexOf(k));
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it("every clause has a title, a hint and text", () => {
    for (const k of CLAUSE_KEYS) {
      expect(CLAUSES[k].title).not.toBe("");
      expect(CLAUSES[k].hint).not.toBe("");
      expect(CLAUSES[k].body.length).toBeGreaterThan(0);
    }
  });

  it("no em dashes in the library", () => {
    expect(JSON.stringify(CLAUSES)).not.toMatch(/—/);
  });

  it("fills values from the deal and asks for the ones it lacks", () => {
    const deal = testDeal();
    const ctx = { deal, result: check(deal) };
    const doc = contractTemplate("fixed_price", ids());
    expect(missingIn(doc, ctx)).toEqual(["provider.name", "terms.governing_law"]);
    const text = docText(doc, ctx);
    expect(text).toContain("Mara Ortiz of Harbor Clinics");
    expect(text).toContain("due within 14 days");
    expect(text).toContain("[ADD: Your name]");

    const signed = testDeal({
      terms: { ...deal.terms, providerName: "Sam Lee", governingLaw: "Ontario" },
    });
    const ctx2 = { deal: signed, result: check(signed) };
    expect(missingIn(doc, ctx2)).toEqual([]);
    expect(docText(doc, ctx2)).toContain("laws of Ontario.");
  });

  it("hourly terms read in the deal's currency", () => {
    const base = testDeal();
    const deal = testDeal({ terms: { ...base.terms, hourlyRate: 7500n, retainerHours: 1 } });
    const text = docText(contractTemplate("hourly_retainer", ids()), {
      deal,
      result: check(deal),
    });
    expect(text).toContain("charges $75.00 per hour");
    expect(text).toContain("reserves 1 hour of");
  });

  it("renders clauses as sections, tables included", () => {
    const deal = testDeal();
    const html = renderBody(contractTemplate("milestone_sow", ids()), {
      deal,
      result: check(deal),
    });
    expect(html).toContain('<section class="clause"><h2>Who this is between</h2>');
    expect(html).toContain("<th>Milestone</th>");
    expect(html).toContain("<th>Payment</th>");
  });

  it("the NDA lists its exceptions", () => {
    const doc = contractTemplate("mutual_nda", ids());
    const deal = testDeal();
    expect(docText(doc, { deal, result: check(deal) })).toContain(
      "- is or becomes public through no fault",
    );
  });
});

describe("toggleClause", () => {
  it("turns a clause off, and back on in its usual place", () => {
    const doc = contractTemplate("fixed_price", ids());
    const off = toggleClause(doc, "late_payment", false, ids());
    expect(clausesIn(off).has("late_payment")).toBe(false);
    const on = toggleClause(off, "late_payment", true, ids());
    expect(keys(on)).toEqual(keys(doc));
  });

  it("puts a new clause after the ones that come before it", () => {
    const doc = contractTemplate("fixed_price", ids());
    const next = toggleClause(doc, "non_solicit", true, ids());
    const k = keys(next);
    expect(k.indexOf("non_solicit")).toBe(k.indexOf("independent") + 1);
  });

  it("puts a first-in-order clause before the others, and keeps the title on top", () => {
    const doc = toggleClause(contractTemplate("fixed_price", ids()), "parties", false, ids());
    const next = toggleClause(doc, "parties", true, ids());
    expect(nth(next.content, 0).type).toBe("heading");
    expect(nth(keys(next), 0)).toBe("parties");
  });

  it("adds to the end of a document with no clauses", () => {
    const doc: DealDoc = {
      type: "doc",
      content: [{ type: "paragraph", attrs: { id: "p" }, content: [{ type: "text", text: "Hi" }] }],
    };
    const next = toggleClause(doc, "entire", true, ids());
    expect(nth(next.content, 1).type).toBe("clause");
  });

  it("returns the same document when nothing changes", () => {
    const doc = contractTemplate("mutual_nda", ids());
    expect(toggleClause(doc, "nda_term", true, ids())).toBe(doc);
    expect(toggleClause(doc, "payment", false, ids())).toBe(doc);
  });
});

describe("edits to a clause", () => {
  it("notices an edit and puts the library text back", () => {
    const doc = contractTemplate("fixed_price", ids());
    expect(clauseEdited(doc, "warranty")).toBe(false);
    expect(clauseEdited(doc, "nda_term")).toBe(false);
    const edited: DealDoc = {
      ...doc,
      content: doc.content.map((b) =>
        b.type === "clause" && b.attrs.key === "warranty"
          ? {
              ...b,
              content: [...b.content.slice(0, 1), nth(clauseBlock("entire", ids()).content, 1)],
            }
          : b,
      ),
    };
    expect(clauseEdited(edited, "warranty")).toBe(true);
    const reset = resetClause(edited, "warranty", ids());
    expect(clauseEdited(reset, "warranty")).toBe(false);
    expect(keys(reset)).toEqual(keys(doc));
  });
});
