import { getSchema } from "@tiptap/core";
import { Node } from "@tiptap/pm/model";
import { describe, expect, it } from "vitest";
import { newBlockId } from "@applyvue/core/documents";
import { CONTRACT_TEMPLATES, contractTemplate } from "@applyvue/core/deal/contract";
import { budgetTemplate, dealDocSchema, timelineTemplate } from "@applyvue/core/deal/document";
import { DealBridge, dealExtensions } from "./deal.js";

const schema = getSchema(dealExtensions());

describe("deal document schema", () => {
  it("adds headings, values and tables to the proposal's nodes", () => {
    expect(Object.keys(schema.nodes).sort()).toEqual(
      [
        "bulletList",
        "clause",
        "dataBlock",
        "doc",
        "hardBreak",
        "heading",
        "listItem",
        "orderedList",
        "paragraph",
        "text",
        "variable",
      ].sort(),
    );
  });

  it("loads every template and gives back what the server accepts", () => {
    const contracts = CONTRACT_TEMPLATES.map((t) => contractTemplate(t, newBlockId));
    for (const doc of [budgetTemplate(newBlockId), timelineTemplate(newBlockId), ...contracts]) {
      const node = Node.fromJSON(schema, doc);
      node.check();
      expect(dealDocSchema.parse(node.toJSON())).toEqual(doc);
    }
  });

  it("tells every watcher when the deal changes", () => {
    const view = { value: () => "1", label: () => "x", table: () => "" };
    const bridge = new DealBridge(view);
    let painted = 0;
    const stop = bridge.watch(() => painted++);
    bridge.set({ ...view, value: () => "2" });
    stop();
    bridge.set(view);
    expect(painted).toBe(1);
    expect(bridge.view).toBe(view);
  });
});
