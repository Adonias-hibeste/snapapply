import { describe, expect, it } from "vitest";
import { docFromText, type Doc } from "./documents.js";
import { docToHtml, missingFacts, prepareSend } from "./send.js";

let n = 0;
const doc = (text: string) => docFromText(text, () => `b${String(++n)}`);
const opts = { connectionNoteLimit: 200 };

describe("prepareSend", () => {
  it("passes a finished email", () => {
    const out = prepareSend(doc("Hi Sara,\n\nI built ClinicQueue."), "Booking app", "email", opts);
    expect(out.blockers).toEqual([]);
    expect(out.text).toBe("Hi Sara,\n\nI built ClinicQueue.");
  });

  it("blocks missing facts, in the subject too", () => {
    const out = prepareSend(
      doc("I have [ADD: years of Flutter] of Flutter."),
      "[ADD: role name]",
      "email",
      opts,
    );
    expect(out.blockers).toEqual(["Fill in 2 missing facts: role name; years of Flutter."]);
  });

  it("needs a subject for email only", () => {
    expect(prepareSend(doc("Hi"), " ", "email", opts).blockers).toEqual(["Add a subject line."]);
    expect(prepareSend(doc("Hi"), null, "upwork", opts).blockers).toEqual([]);
  });

  it("joins a connection note into one line and holds it to the limit", () => {
    const out = prepareSend(doc("Hi Sara,\nquick note.\n\nThanks"), null, "linkedin_note", {
      connectionNoteLimit: 20,
    });
    expect(out.text).toBe("Hi Sara, quick note. Thanks");
    expect(out.limit).toBe(20);
    expect(out.blockers).toEqual(["7 characters over the limit of 20. Make it shorter."]);
  });

  it("blocks an empty proposal", () => {
    const empty: Doc = { type: "doc", content: [] };
    expect(prepareSend(empty, null, "chat", opts).blockers).toEqual(["The proposal is empty."]);
  });
});

describe("docToHtml", () => {
  it("keeps paragraphs, line breaks, lists and marks, and escapes text", () => {
    const d: Doc = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          attrs: { id: "p" },
          content: [
            { type: "text", text: "A <b> & " },
            { type: "text", text: "bold", marks: [{ type: "bold" }] },
            { type: "hardBreak" },
            { type: "text", text: "next" },
          ],
        },
        ...doc("1. one\n2. two").content,
      ],
    };
    expect(docToHtml(d)).toBe(
      "<p>A &lt;b&gt; &amp; <strong>bold</strong><br>next</p><ol><li>one</li><li>two</li></ol>",
    );
  });
});

it("lists missing facts", () => {
  expect(missingFacts("a [ADD: rate] b [ADD:  start date ]")).toEqual(["rate", "start date"]);
});
