import { z } from "zod";
import { isSampleChannel, type Sample, type Style } from "./profile/style.js";

// The user's voice: how their own messages read. Built from their samples, then theirs to edit.
// Drafts get it as the style guide, the samples as examples, and the phrases to avoid as banned.

export const EMOJI_USE = ["never", "sometimes", "often"] as const;

export const voiceProfileSchema = z.object({
  tone: z.string().max(300).catch(""),
  sentenceLength: z.string().max(120).catch(""),
  openings: z.array(z.string().max(120)).max(8).catch([]),
  signOffs: z.array(z.string().max(120)).max(8).catch([]),
  usePhrases: z.array(z.string().max(120)).max(15).catch([]),
  avoidPhrases: z.array(z.string().max(120)).max(30).catch([]),
  emoji: z.enum(EMOJI_USE).catch("never"),
  rules: z.array(z.string().max(300)).max(20).catch([]),
});
export type VoiceProfile = z.infer<typeof voiceProfileSchema>;

export const MIN_VOICE_SAMPLES = 3;
export const MAX_VOICE_SAMPLES = 20;

export const parseVoiceProfile = (value: unknown): VoiceProfile =>
  voiceProfileSchema.parse(value ?? {});

const SENTENCE = /[^.!?\n]+[.!?]*/g;
const WORDS = /[\p{L}\p{N}'’-]+/gu;
// Pictographs and flags; digits and # alone are not emoji.
const EMOJI = /\p{Extended_Pictographic}|\p{Regional_Indicator}/u;

/** Average words per sentence, said in words a person can edit. */
export function describeSentenceLength(texts: string[]): string {
  const sentences = texts
    .flatMap((t) => t.match(SENTENCE) ?? [])
    .map((s) => (s.match(WORDS) ?? []).length)
    // Greetings, names and sign-offs on their own line are not sentences.
    .filter((n) => n >= 3);
  if (sentences.length === 0) return "";
  const average = Math.round(sentences.reduce((a, b) => a + b, 0) / sentences.length);
  const kind = average <= 10 ? "Short" : average <= 18 ? "Medium" : "Long";
  return `${kind} sentences, about ${String(average)} words`;
}

/** How often the samples use emoji: never, in some samples, or in most. */
export function emojiUse(texts: string[]): (typeof EMOJI_USE)[number] {
  const withEmoji = texts.filter((t) => EMOJI.test(t)).length;
  if (withEmoji === 0) return "never";
  return withEmoji * 2 > texts.length ? "often" : "sometimes";
}

/** The voice as the drafting prompt reads it. */
export function voiceGuide(voice: VoiceProfile): string {
  const list = (items: string[]) => (items.length ? items.map((i) => `"${i}"`).join(" · ") : "");
  return [
    voice.tone && `- Tone: ${voice.tone}`,
    voice.sentenceLength && `- Sentence length: ${voice.sentenceLength}`,
    voice.openings.length > 0 && `- Openings they use: ${list(voice.openings)}`,
    voice.signOffs.length > 0 && `- Sign-offs they use: ${list(voice.signOffs)}`,
    voice.usePhrases.length > 0 && `- Phrases they use: ${list(voice.usePhrases)}`,
    `- Emoji: ${voice.emoji === "never" ? "never" : voice.emoji === "often" ? "often" : "now and then"}`,
  ]
    .filter(Boolean)
    .join("\n");
}

export interface StoredSample {
  channel: string;
  body: string;
}

/** The Style drafts use, from the voice profile and the samples. */
export function styleFromVoice(voice: VoiceProfile, samples: StoredSample[]): Style {
  const asSamples: Sample[] = samples.map((s) => ({
    channel: isSampleChannel(s.channel) ? s.channel : null,
    text: s.body,
  }));
  return { rules: voice.rules, samples: asSamples, guide: voiceGuide(voice) };
}
