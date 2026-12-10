import { describe, expect, it } from "vitest";
import {
  describeSentenceLength,
  emojiUse,
  parseVoiceProfile,
  styleFromVoice,
  voiceGuide,
} from "./voice.js";

describe("voice", () => {
  it("measures sentence length from the samples", () => {
    expect(
      describeSentenceLength(["Hi Sam,\nThanks for this. Happy to help with the app.\nBest,\nAda"]),
    ).toBe("Short sentences, about 5 words");
    expect(describeSentenceLength([])).toBe("");
  });

  it("counts emoji per sample, not digits", () => {
    expect(emojiUse(["Thanks!", "Call me at 5", "#1 choice"])).toBe("never");
    expect(emojiUse(["Thanks 🙏", "Sure", "Ok"])).toBe("sometimes");
    expect(emojiUse(["Thanks 🙏", "Great 🎉", "Ok"])).toBe("often");
  });

  it("reads stored profiles safely", () => {
    expect(parseVoiceProfile({ tone: "Warm", emoji: "loads" })).toMatchObject({
      tone: "Warm",
      emoji: "never",
      openings: [],
    });
    expect(parseVoiceProfile(null).rules).toEqual([]);
  });

  it("turns the voice into the style drafts use", () => {
    const voice = parseVoiceProfile({
      tone: "Direct and warm",
      openings: ["Hi Sam,"],
      rules: ["No exclamation marks"],
      emoji: "never",
    });
    const style = styleFromVoice(voice, [{ channel: "email", body: "Hi Sam, thanks." }]);
    expect(style.rules).toEqual(["No exclamation marks"]);
    expect(style.samples).toEqual([{ channel: "email", text: "Hi Sam, thanks." }]);
    expect(voiceGuide(voice)).toContain('- Openings they use: "Hi Sam,"');
    expect(style.guide).toContain("- Emoji: never");
  });
});
