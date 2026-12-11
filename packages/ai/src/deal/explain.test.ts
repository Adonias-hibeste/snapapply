import { describe, expect, it } from "vitest";
import { contractTemplate } from "@applyvue/core/deal/contract";
import type { DealDoc } from "@applyvue/core/deal/document";
import { testDeal } from "@applyvue/core/deal/testDeal";
import type { AiProvider, StructuredRequest } from "../provider.js";
import { explainClause, explainSystem } from "./explain.js";
import { StandInDealAi } from "./standIn.js";

const ids = () => {
  let n = 0;
  return () => `x${String(n++)}`;
};
const deps = { provider: new StandInDealAi(), model: "stand-in", banned: ["leverage"] };

/** The fixed price contract with one paragraph of the payment clause rewritten. */
function editedContract(): DealDoc {
  const doc = contractTemplate("fixed_price", ids());
  return {
    ...doc,
    content: doc.content.map((b) =>
      b.type === "clause" && b.attrs.key === "payment"
        ? {
            ...b,
            content: [
              ...b.content.slice(0, 1),
              {
                type: "paragraph",
                attrs: { id: "p" },
                content: [{ type: "text", text: "Paid within 90 days." }],
              },
            ],
          }
        : b,
    ),
  };
}

describe("explainClause", () => {
  it("explains with the deal's values and says nothing about changes when unedited", async () => {
    const r = await explainClause(
      deps,
      testDeal(),
      contractTemplate("fixed_price", ids()),
      "payment",
    );
    expect(r.summary).toMatch(/\$4,000\.00|deposit/i);
    expect(r.forYou.length).toBeGreaterThan(10);
    expect(r.changes).toBeNull();
  });

  it("sends the library text only for an edited clause and keeps the model's changes", async () => {
    let seen = "";
    const provider: AiProvider = {
      generateStructured: <T>(req: StructuredRequest<T>) => {
        seen = req.text;
        return Promise.resolve({
          data: req.schema.parse({
            summary: "You are paid — within 90 days.",
            forYou: "Sets when you are paid.",
            watchOut: null,
            changes: "You gave the client 90 days instead of the usual.",
          }),
          model: "m",
          usage: { inputTokens: 1, outputTokens: 1, costUsd: 0 },
          latencyMs: 1,
        });
      },
    };
    const r = await explainClause({ ...deps, provider }, testDeal(), editedContract(), "payment");
    expect(seen).toContain("<library>");
    expect(seen).toContain("Paid within 90 days.");
    expect(r.summary).toBe("You are paid, within 90 days.");
    expect(r.changes).toContain("90 days");

    // Unedited: no library text sent, and any "changes" from the model is dropped.
    const plain = await explainClause(
      { ...deps, provider },
      testDeal(),
      contractTemplate("fixed_price", ids()),
      "payment",
    );
    expect(seen).not.toContain("<library>");
    expect(plain.changes).toBeNull();
  });

  it("sends the payment schedule's rows, not a placeholder", async () => {
    let seen = "";
    const provider: AiProvider = {
      generateStructured: <T>(req: StructuredRequest<T>) => {
        seen = req.text;
        return Promise.resolve({
          data: req.schema.parse({ summary: "s", forYou: "f", watchOut: null, changes: null }),
          model: "m",
          usage: { inputTokens: 1, outputTokens: 1, costUsd: 0 },
          latencyMs: 1,
        });
      },
    };
    await explainClause(
      { ...deps, provider },
      testDeal(),
      contractTemplate("fixed_price", ids()),
      "payment",
    );
    expect(seen).toContain('- Beta: 40% ($1,600.00) when "Beta" is delivered');
    expect(seen).not.toContain("[Payment schedule]");
    await explainClause(
      { ...deps, provider },
      testDeal(),
      contractTemplate("milestone_sow", ids()),
      "milestones",
    );
    expect(seen).toMatch(/- Beta: 2027-01-04 to \d{4}-\d{2}-\d{2}, then 3 days of review/);
    await explainClause(
      { ...deps, provider },
      testDeal(),
      contractTemplate("fixed_price", ids()),
      "scope",
    );
    expect(seen).toContain("Total: $4,000.00");
  });

  it("refuses a clause that isn't in the contract", async () => {
    await expect(
      explainClause(deps, testDeal(), contractTemplate("mutual_nda", ids()), "payment"),
    ).rejects.toThrow();
  });

  it("flags values still to fill, with the stand-in", async () => {
    const r = await explainClause(
      deps,
      testDeal(),
      contractTemplate("fixed_price", ids()),
      "governing_law",
    );
    expect(r.watchOut).toContain("filling in");
  });

  it("keeps the rules in the prompt", () => {
    const s = explainSystem(["leverage"]);
    expect(s).toContain("leverage");
    expect(s).toContain("not legal advice");
    expect(s).not.toMatch(/[—–]/);
  });
});
