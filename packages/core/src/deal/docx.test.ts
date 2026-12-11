import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { check } from "./checker.js";
import { contractTemplate } from "./contract.js";
import { budgetTemplate } from "./document.js";
import { documentDocx } from "./docx.js";
import { format } from "./money.js";
import { testDeal } from "./testDeal.js";

let n = 0;
const id = () => `b${String(n++)}`;

async function xml(bytes: Uint8Array, part = "document"): Promise<string> {
  const zip = await JSZip.loadAsync(bytes);
  return (await zip.file(`word/${part}.xml`)?.async("string")) ?? "";
}

describe("documentDocx", () => {
  it("writes the contract with its values, lists and the payment table", async () => {
    const deal = testDeal();
    const ctx = { deal, result: check(deal) };
    const bytes = await documentDocx(
      contractTemplate("fixed_price", id),
      ctx,
      "ledger",
      "Contract",
    );
    expect(String.fromCharCode(bytes[0] ?? 0, bytes[1] ?? 0)).toBe("PK");
    const doc = await xml(bytes);
    expect(await xml(bytes, "styles")).toContain("Georgia");
    expect(doc).toContain(format(check(deal).totals.total));
    expect(doc).toContain("<w:tbl>");
    expect(doc).toContain("On signing");
  });

  it("marks missing values and keeps tables in step with the HTML", async () => {
    const deal = { ...testDeal(), client: { name: "", company: null } };
    const ctx = { deal, result: check(deal) };
    const bytes = await documentDocx(budgetTemplate(id), ctx, "slate", "Budget");
    const doc = await xml(bytes);
    expect(doc).toContain("[ADD: ");
    expect(doc).toContain('w:highlight w:val="yellow"');
    expect(doc).toContain("Subtotal");
    expect(doc).toContain('w:fill="F2F2F2"');
    expect(await xml(bytes, "styles")).toContain("Arial");
  });

  it("keeps bold, italic, line breaks and numbered lists that restart", async () => {
    const deal = testDeal();
    const ctx = { deal, result: check(deal) };
    const text = (t: string, mark?: "bold" | "italic") => ({
      type: "text" as const,
      text: t,
      ...(mark && { marks: [{ type: mark }] }),
    });
    const item = (t: string) => ({
      type: "listItem" as const,
      attrs: { id: id() },
      content: [{ type: "paragraph" as const, attrs: { id: id() }, content: [text(t)] }],
    });
    const doc = {
      type: "doc" as const,
      content: [
        {
          type: "paragraph" as const,
          attrs: { id: id() },
          content: [text("Strong", "bold"), { type: "hardBreak" as const }, text("Soft", "italic")],
        },
        { type: "orderedList" as const, attrs: { id: id() }, content: [item("One"), item("Two")] },
        { type: "orderedList" as const, attrs: { id: id() }, content: [item("Again")] },
      ],
    };
    const out = await xml(await documentDocx(doc, ctx, "plain", "Notes"));
    expect(out).toContain("<w:b/>");
    expect(out).toContain("<w:i/>");
    expect(out).toContain("<w:br/>");
    expect(out.match(/<w:numId w:val="(\d+)"\/>/g)?.length).toBe(3);
    expect(new Set(out.match(/<w:numId w:val="\d+"\/>/g)).size).toBe(2);
  });
});
