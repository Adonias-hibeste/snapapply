import { describe, expect, it } from "vitest";
import { editWarnings } from "./edit.js";

const check = (before: string, after: string, banned: string[] = []) =>
  editWarnings({ before, after, banned });

describe("editWarnings", () => {
  it("passes a plain rewording", () => {
    expect(
      check(
        "I built a booking app in Flutter for 3 clinics.",
        "I built a Flutter booking app used by 3 clinics.",
      ),
    ).toEqual({ warnings: [], missing: [] });
  });

  it("flags numbers, amounts, emails and links the original did not have", () => {
    const { warnings } = check(
      "I built a booking app.",
      "I built a booking app with 5,000 users for $20/hour. See https://x.example or me@x.example.",
    );
    expect(warnings).toEqual([
      "Adds an amount: $20. Check it is right.",
      "Adds a number: 5000. Check it is true.",
      "Adds an email: me@x.example.",
      "Adds a link: https://x.example.",
    ]);
  });

  it("counts numbers written as words as the same number", () => {
    expect(
      check(
        "In the first week I set up. In the second week I build.",
        "Week 1: set up. Week 2: build.",
      ).warnings,
    ).toEqual([]);
    expect(check("In the first week.", "Week 3.").warnings).toEqual([
      "Adds a number: 3. Check it is true.",
    ]);
  });

  it("collects [ADD: …] marks as facts the user must give", () => {
    expect(check("I can help.", "I have [ADD: years of Flutter] of Flutter work.")).toEqual({
      warnings: [],
      missing: ["years of Flutter"],
    });
  });

  it("flags new dashes, emojis and avoided phrases, but not ones already there", () => {
    expect(check("Hi — I can help 🙂", "Hi — I can help 🙂").warnings).toEqual([]);
    expect(
      check("I can help.", "I can help — I am passionate 🙂", ["passionate"]).warnings,
    ).toEqual([
      "Uses phrases you avoid: passionate.",
      "Uses a dash as punctuation.",
      "Adds an emoji.",
    ]);
  });
});
