import { describe, expect, it } from "vitest";
import { blockIds, docFromText, docSchema, docToText } from "./documents.js";

const counter = () => {
  let n = 0;
  return () => `b${String(++n)}`;
};

describe("docFromText", () => {
  it("splits paragraphs on blank lines and keeps single line breaks", () => {
    const doc = docFromText(
      "Hi Sara,\n\nI built ClinicQueue.\nIt is in Flutter.\n\n\nBest,\nLena",
      counter(),
    );
    expect(doc.content).toHaveLength(3);
    expect(doc.content[1]).toEqual({
      type: "paragraph",
      attrs: { id: "b2" },
      content: [
        { type: "text", text: "I built ClinicQueue." },
        { type: "hardBreak" },
        { type: "text", text: "It is in Flutter." },
      ],
    });
  });

  it("turns '- ' and '1. ' paragraphs into lists", () => {
    const doc = docFromText("Plan:\n\n- Booking\n- Queue\n\n2. Design\n3. Build", counter());
    expect(doc.content.map((b) => b.type)).toEqual(["paragraph", "bulletList", "orderedList"]);
    expect(doc.content[2]).toMatchObject({ attrs: { start: 2 } });
  });

  it("gives every block its own id", () => {
    const doc = docFromText("A\n\n- one\n- two", counter());
    const ids = blockIds(doc);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toHaveLength(1 + 1 + 2 * 2);
  });
});

describe("docToText", () => {
  it("round-trips a draft's plain text exactly", () => {
    const text =
      "Hi Sara,\n\nI built ClinicQueue.\nIt is in Flutter.\n\n- Booking\n- Queue\n\n2. Design\n3. Build\n\nBest,\nLena";
    expect(docToText(docFromText(text, counter()))).toBe(text);
  });
});

describe("docSchema", () => {
  it("accepts what docFromText makes", () => {
    expect(docSchema.safeParse(docFromText("Hi\n\n- a", counter())).success).toBe(true);
  });

  it("refuses unknown nodes, marks and blocks without ids", () => {
    const bad = [
      { type: "doc", content: [{ type: "image", attrs: { id: "x", src: "https://x" } }] },
      {
        type: "doc",
        content: [
          {
            type: "paragraph",
            attrs: { id: "x" },
            content: [{ type: "text", text: "a", marks: [{ type: "link" }] }],
          },
        ],
      },
      { type: "doc", content: [{ type: "paragraph", attrs: {} }] },
    ];
    for (const doc of bad) expect(docSchema.safeParse(doc).success).toBe(false);
  });
});
