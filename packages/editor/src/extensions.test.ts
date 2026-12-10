import { getSchema } from "@tiptap/core";
import { Node } from "@tiptap/pm/model";
import { describe, expect, it } from "vitest";
import { docFromText, docSchema, newBlockId } from "@applyvue/core/documents";
import { proposalExtensions } from "./extensions.js";

const schema = getSchema(proposalExtensions());

describe("proposal schema", () => {
  it("allows only plain-message nodes and marks", () => {
    expect(Object.keys(schema.nodes).sort()).toEqual(
      ["bulletList", "doc", "hardBreak", "listItem", "orderedList", "paragraph", "text"].sort(),
    );
    expect(Object.keys(schema.marks).sort()).toEqual(["bold", "italic"]);
  });

  it("loads a document made from a draft and keeps its block ids", () => {
    const doc = docFromText(
      "Hi,\n\nI built ClinicQueue.\nIn Flutter.\n\n- Booking\n- Queue\n\n1. Design\n2. Build",
      newBlockId,
    );
    const node = Node.fromJSON(schema, doc);
    node.check();
    // What the editor gives back is accepted by the server's check, ids included.
    const back = docSchema.parse(node.toJSON());
    expect(back).toEqual(docSchema.parse(doc));
  });
});
