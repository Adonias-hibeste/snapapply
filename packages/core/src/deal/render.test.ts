import { describe, expect, it } from "vitest";
import { check } from "./checker.js";
import { budgetTemplate, timelineTemplate, type DealDoc } from "./document.js";
import { THEMES, renderBody, renderDocument } from "./render.js";
import { nth, testDeal } from "./testDeal.js";
import type { Deal } from "./deal.js";

let n = 0;
const newId = () => `b${String(++n)}`;
const ctx = (deal: Deal = testDeal()) => ({ deal, result: check(deal) });

describe("render", () => {
  it("renders the budget with its tables and filled values", () => {
    const html = renderBody(budgetTemplate(newId), ctx());
    expect(html).toContain("<h1>Budget for Harbor Clinics</h1>");
    expect(html).toContain("The total is $4,000.00.");
    expect(html).toContain(
      '<tr class="total"><td colspan="3">Total</td><td class="num">$4,000.00</td></tr>',
    );
    expect(html).toContain(
      '<tr class="off"><td>Push notifications<span class="tag">Optional</span>',
    );
    expect(html).toContain(
      '<td>Deposit</td><td>On signing</td><td class="num">30%</td><td class="num">$1,200.00</td>',
    );
    expect(html).toContain("On delivery of Beta");
  });

  it("shows discount, tax and selected add-ons only when there are some", () => {
    const deal = testDeal({
      discount: { kind: "amount", amount: 10_000n },
      tax: { label: "VAT", bp: 2000 },
    });
    deal.items[2] = { ...nth(deal.items, 2), selected: true };
    const html = renderBody(budgetTemplate(newId), ctx(deal));
    expect(html).toContain('<td colspan="3">Discount</td><td class="num">−$100.00</td>');
    expect(html).toContain("VAT (20%)");
    expect(html).toContain('<span class="tag">Add-on</span>');
    expect(renderBody(budgetTemplate(newId), ctx())).not.toContain("Discount");
  });

  it("renders the timeline with dates and review windows", () => {
    const deal = testDeal();
    deal.milestones.push({
      id: "m3",
      title: "Handover",
      durationDays: 1,
      reviewDays: 0,
      lagDays: 0,
      dependsOn: ["m2"],
    });
    const html = renderBody(timelineTemplate(newId), ctx(deal));
    expect(html).toContain("Work starts on 4 Jan 2027 and ends on 8 Feb 2027.");
    expect(html).toContain(
      "<td>Beta</td><td>4 Jan 2027</td><td>23 Jan 2027</td><td>3 days, until 26 Jan 2027</td>",
    );
    expect(html).toContain("<td>Handover</td><td>8 Feb 2027</td><td>8 Feb 2027</td><td>None</td>");
  });

  it("escapes text, marks missing values and keeps lists and marks", () => {
    const doc: DealDoc = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          attrs: { id: "p" },
          content: [
            {
              type: "text",
              text: "<script>x</script>",
              marks: [{ type: "bold" }, { type: "italic" }],
            },
            { type: "hardBreak" },
            { type: "variable", attrs: { key: "project.deadline" } },
          ],
        },
        {
          type: "heading",
          attrs: { id: "h", level: 3 },
          content: [{ type: "text", text: "Notes" }],
        },
        {
          type: "orderedList",
          attrs: { id: "o", start: 3 },
          content: [
            {
              type: "listItem",
              attrs: { id: "i" },
              content: [
                {
                  type: "paragraph",
                  attrs: { id: "q" },
                  content: [{ type: "text", text: "A & B" }],
                },
              ],
            },
          ],
        },
        {
          type: "bulletList",
          attrs: { id: "u" },
          content: [
            {
              type: "listItem",
              attrs: { id: "j" },
              content: [{ type: "paragraph", attrs: { id: "r" } }],
            },
          ],
        },
      ],
    };
    const deal = testDeal({ deadline: null });
    deal.schedule[1] = { ...nth(deal.schedule, 1), due: { kind: "on_date", date: "2027-02-01" } };
    deal.schedule[2] = {
      ...nth(deal.schedule, 2),
      due: { kind: "on_milestone", milestoneId: "gone" },
    };
    const html = renderBody(doc, ctx(deal));
    expect(html).toContain("<em><strong>&#60;script&#62;x&#60;/script&#62;</strong></em><br>");
    expect(html).toContain('<span class="missing">[ADD: Deadline]</span>');
    expect(html).toContain('<ol start="3"><li>A &#38; B</li></ol>');
    expect(html).toContain("<ul><li></li></ul>");
    expect(html).toContain("<h3>Notes</h3>");
    const schedule = renderBody(
      {
        type: "doc",
        content: [{ type: "dataBlock", attrs: { id: "d", key: "payment_schedule" } }],
      },
      ctx(deal),
    );
    expect(schedule).toContain("1 Feb 2027");
    expect(schedule).toContain("[ADD: milestone]");
  });

  it("makes a whole page in each of the six themes, with no scripts or outside links", () => {
    expect(THEMES).toHaveLength(6);
    for (const theme of THEMES) {
      const page = renderDocument(timelineTemplate(newId), ctx(), theme, "Timeline <1>");
      expect(page).toMatch(/^<!doctype html>/);
      expect(page).toContain("<title>Timeline &#60;1&#62;</title>");
      expect(page).not.toMatch(/<script|https?:\/\//);
    }
    expect(renderDocument(timelineTemplate(newId), ctx(), "slate", "T")).toContain(
      "color-scheme:dark",
    );
  });

  it("shows unknown dates as a question mark", () => {
    const deal = testDeal();
    deal.milestones = deal.milestones.map((m) => ({
      ...m,
      dependsOn: [m.id === "m1" ? "m2" : "m1"],
    }));
    const html = renderBody(timelineTemplate(newId), ctx(deal));
    expect(html).toContain("<td>Beta</td><td>?</td><td>?</td><td>None</td>");
  });
});
