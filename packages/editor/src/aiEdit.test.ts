import { getSchema } from "@tiptap/core";
import { history, undo } from "@tiptap/pm/history";
import { Node } from "@tiptap/pm/model";
import { EditorState } from "@tiptap/pm/state";
import { describe, expect, it } from "vitest";
import { docFromText, newBlockId } from "@applyvue/core/documents";
import { applyChangesTr, changesFor, editTarget } from "./aiEdit.js";
import { proposalExtensions } from "./extensions.js";

const schema = getSchema(proposalExtensions());
const TEXT =
  "Hi Sara,\n\nI think I can build your booking app.\nI built ClinicQueue.\n\n- Booking\n- Queue";
const state = () =>
  EditorState.create({
    doc: Node.fromJSON(schema, docFromText(TEXT, newBlockId)),
    plugins: [history()],
  });
const text = (s: EditorState) => s.doc.textBetween(0, s.doc.content.size, "\n\n", "\n");
const all = (n: number) => new Set(Array.from({ length: n }, (_, i) => i));

describe("editTarget", () => {
  it("takes every paragraph, list items included, when nothing is selected", () => {
    const t = editTarget(state().doc, 0, 0);
    expect(t.whole).toBe(true);
    expect(t.text).toBe(
      "Hi Sara,\n\nI think I can build your booking app.\nI built ClinicQueue.\n\nBooking\n\nQueue",
    );
  });

  it("clips a selection to the paragraphs it touches, with positions that match the text", () => {
    const doc = state().doc;
    const full = editTarget(doc, 0, 0);
    const second = full.segments[1];
    if (!second) throw new Error("no second paragraph");
    const t = editTarget(doc, second.from + 2, second.from + 7);
    expect(t.text).toBe("think");
    expect(doc.textBetween(second.from, second.to, "\n", "\n")).toBe(second.text);
  });
});

describe("applying an AI edit", () => {
  it("diffs paragraph by paragraph and applies in one undo step", () => {
    const s = state();
    const target = editTarget(s.doc, 0, 0);
    const out =
      "Hi Sara,\n\nI can build your booking app.\nI built ClinicQueue in Flutter.\n\nBooking\n\nQueue";
    const changes = changesFor(target, out);
    expect(changes.map((c) => [c.before, c.insert])).toEqual([
      ["think I ", ""],
      ["", " in Flutter"],
    ]);
    const next = s.apply(applyChangesTr(s, changes, all(changes.length)));
    expect(text(next)).toContain("I can build your booking app.\nI built ClinicQueue in Flutter.");
    // One ⌘Z takes the whole AI change back.
    let undone = next;
    undo(next, (tr) => (undone = next.apply(tr)));
    expect(text(undone)).toBe(text(s));
  });

  it("applies only the changes the user kept", () => {
    const s = state();
    const changes = changesFor(
      editTarget(s.doc, 0, 0),
      "Hello Sara,\n\nI can build your booking app.\nI built ClinicQueue.\n\nBooking\n\nQueue",
    );
    expect(changes).toHaveLength(2);
    const next = s.apply(applyChangesTr(s, changes, new Set([1])));
    expect(text(next).startsWith("Hi Sara,")).toBe(true);
    expect(text(next)).toContain("I can build");
  });

  it("keeps a line break in an addition as a line break", () => {
    const s = state();
    const target = editTarget(s.doc, 0, 0);
    const changes = changesFor(target, target.text.replace("Hi Sara,", "Hi\nSara,"));
    const next = s.apply(applyChangesTr(s, changes, all(changes.length)));
    expect(next.doc.firstChild?.childCount).toBe(3);
  });

  it("replaces whole paragraphs when the model changed how many there are", () => {
    const s = state();
    const second = editTarget(s.doc, 0, 0).segments[1];
    if (!second) throw new Error("no second paragraph");
    const target = editTarget(s.doc, second.from, second.to);
    const changes = changesFor(target, "I can build it.\n\nI built ClinicQueue.");
    expect(changes).toHaveLength(1);
    expect(changes[0]?.blocks).toBe(true);
    const next = s.apply(applyChangesTr(s, changes, all(1)));
    expect(text(next)).toBe(
      "Hi Sara,\n\nI can build it.\n\nI built ClinicQueue.\n\nBooking\n\nQueue",
    );
  });
});
