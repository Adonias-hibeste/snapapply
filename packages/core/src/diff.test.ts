import { describe, expect, it } from "vitest";
import { applyChanges, diffText } from "./diff.js";

const all = (n: number) => new Set(Array.from({ length: n }, (_, i) => i));

describe("diffText", () => {
  it("finds nothing when the text is the same", () => {
    expect(diffText("Same text.", "Same text.")).toEqual([]);
  });

  it("marks a replaced word with its offsets in the original", () => {
    const before = "I think I can build it.";
    // Keeps the first "I" and removes "think I " after it.
    expect(diffText(before, "I can build it.")).toEqual([{ from: 2, to: 10, insert: "" }]);
    const [change] = diffText("I built a booking app.", "I built a queue app.");
    expect(change).toEqual({ from: 10, to: 17, insert: "queue" });
  });

  it("joins changes separated by one space into one decision", () => {
    expect(diffText("the quick brown fox", "the slow red fox")).toEqual([
      { from: 4, to: 15, insert: "slow red" },
    ]);
  });

  it("rebuilds the edit when every change is accepted, and the original when none is", () => {
    const pairs = [
      [
        "I think I could maybe help with your app next week.",
        "I can help with your app next week.",
      ],
      ["Hi,\nThanks for the post.", "Hello,\nThanks a lot for your post!"],
      ["", "New text."],
      ["Old text.", ""],
    ] as const;
    for (const [before, after] of pairs) {
      const changes = diffText(before, after);
      expect(applyChanges(before, changes, all(changes.length))).toBe(after);
      expect(applyChanges(before, changes, new Set())).toBe(before);
    }
  });

  it("applies only the accepted changes", () => {
    const before = "I think it is maybe ready.";
    const changes = diffText(before, "It is ready.");
    expect(changes.length).toBeGreaterThan(1);
    const partial = applyChanges(before, changes, new Set([changes.length - 1]));
    expect(partial).not.toBe(before);
    expect(partial).not.toBe("It is ready.");
  });
});
