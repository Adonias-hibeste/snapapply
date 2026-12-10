import { describe, expect, it } from "vitest";
import type { AiProvider } from "../provider.js";
import { buildVoiceProfile, buildVoiceText, grounded } from "./voice.js";

const samples = [
  { channel: "email", body: "Hi Sam,\nThanks for the note. Happy to jump on a call.\nBest,\nAda" },
  {
    channel: "upwork",
    body: "Hi Maria Lopez, I read your post twice. Happy to jump on a call.\nCheers",
  },
  { channel: "linkedin_message", body: "Hey! Quick one: are you still hiring? 🙂" },
];

describe("grounded", () => {
  it("keeps phrases from the samples, with [Name] for any name", () => {
    expect(
      grounded(["Hi [Name],", "Happy to jump on a call", "Dear Sir or Madam"], samples, 5),
    ).toEqual(["Hi [Name],", "Happy to jump on a call"]);
  });

  it("drops repeats and keeps the limit", () => {
    expect(grounded(["Cheers", "cheers", "Best,"], samples, 1)).toEqual(["Cheers"]);
  });
});

describe("buildVoiceProfile", () => {
  it("marks the samples as data and measures what code can measure", async () => {
    expect(buildVoiceText(samples)).toContain('<sample n="2" channel="upwork">');
    const provider = {
      generateStructured: () =>
        Promise.resolve({
          data: {
            tone: "Warm and direct.",
            openings: ["Hi [Name],", "To whom it may concern"],
            sign_offs: ["Best,", "Cheers"],
            use_phrases: ["Happy to jump on a call"],
            avoid_phrases: ["I hope this email finds you well"],
            rules: ["Keeps messages short"],
          },
          model: "m",
          usage: { inputTokens: 1, outputTokens: 1, costUsd: 0 },
          latencyMs: 1,
        }),
    } as unknown as AiProvider;
    const { voice } = await buildVoiceProfile(provider, "m", samples);
    expect(voice.openings).toEqual(["Hi [Name],"]);
    expect(voice.signOffs).toEqual(["Best,", "Cheers"]);
    expect(voice.emoji).toBe("sometimes");
    expect(voice.sentenceLength).toMatch(/^Short sentences/);
    expect(voice.avoidPhrases).toEqual(["I hope this email finds you well"]);
  });
});
