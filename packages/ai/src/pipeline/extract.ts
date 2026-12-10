import type { AiProvider, ImageInput, StructuredResult } from "../provider.js";
import { channelFromNote } from "@applyvue/core/pipeline/channel";
import { isoDate } from "@applyvue/core/jobRows";
import { buildExtractText, EXTRACT_SYSTEM } from "./extractPrompt.js";
import {
  jobExtractionSchema,
  type ExtractedField,
  type JobExtraction,
} from "@applyvue/core/pipeline/schema";

export interface ExtractInput {
  text?: string;
  images?: ImageInput[];
  note?: string;
  thinking?: boolean;
}

export const EMAIL_PATTERN = /^[^\s@<>()]+@[^\s@<>()]+\.[A-Za-z]{2,}$/;
const UNVERIFIED = 0.3;
const CONTEXT_LIMIT = 2000;
const UNREADABLE_SCREENSHOT = 0.5;

const LOOKALIKE_PAIR = /[01][OolI]|[OolI][01]/;

export function hasLookalikes(value: string): boolean {
  const mixed = /\d/.test(value) && /[A-Za-z]/.test(value);
  return LOOKALIKE_PAIR.test(value) || (mixed && /[0O1lI]/.test(value) && !value.includes("@"));
}

const ANNOUNCED_CODE =
  /\b(?:[Cc]ode|CODE|[Ww]ord|[Kk]eyword)\b[ \t:]*(?:is[ \t]+)?["'“]?([A-Z0-9][A-Za-z0-9-]{3,})/g;

export function findAnnouncedCodes(text: string): { value: string; instruction: string }[] {
  return [...text.matchAll(ANNOUNCED_CODE)].flatMap((match) => {
    const value = (match[1] ?? "").replace(/-+$/, "");
    if (!/\d/.test(value) && value !== value.toUpperCase()) return [];
    const start = text.lastIndexOf("\n", match.index) + 1;
    const end = text.indexOf("\n", match.index);
    return [{ value, instruction: text.slice(start, end === -1 ? undefined : end).trim() }];
  });
}

const clamp = (n: number): number => Math.min(1, Math.max(0, n));

function cleanField(field: ExtractedField): ExtractedField {
  const value = field.value?.trim() ?? "";
  if (value === "" || /^(null|n\/a|none|unknown|not (visible|specified|provided))$/i.test(value)) {
    return { value: null, confidence: 0 };
  }
  return { value, confidence: clamp(field.confidence) };
}

// The prompt forbids guesses in "unreadable", but models add them anyway, so they are cut here.
const GUESS =
  /\s*[([—-]*\s*\b(possibly|probably|perhaps|maybe|likely|could be|might be|presumably|appears to be|best (reading|guess))\b.*$/i;
const withoutGuess = (note: string): string => note.replace(GUESS, "").replace(/[\s,;:([—-]+$/, "");

const cleanList = (list: string[]): string[] => list.map((s) => s.trim()).filter(Boolean);

/** A deadline the post wrote in words is stored as YYYY-MM-DD, so it can be compared. */
function isoDeadline(field: { value: string | null; confidence: number }) {
  return { ...field, value: isoDate(field.value) ?? field.value };
}

export function normalizeExtraction(raw: JobExtraction, input: ExtractInput): JobExtraction {
  const result: JobExtraction = {
    ...raw,
    role: cleanField(raw.role),
    company: cleanField(raw.company),
    contact_name: cleanField(raw.contact_name),
    contact_email: cleanField(raw.contact_email),
    contact_phone: cleanField(raw.contact_phone),
    source_url: cleanField(raw.source_url),
    deadline: isoDeadline(cleanField(raw.deadline)),
    channel_confidence: clamp(raw.channel_confidence),
    requirements: cleanList(raw.requirements),
    asks: cleanList(raw.asks),
    codes: raw.codes
      .map((c) => ({ ...c, value: c.value.trim(), confidence: clamp(c.confidence) }))
      .filter((c) => c.value !== "" && !/^@|:\/\/|\S@\S/.test(c.value)),
    first_line_instruction: raw.first_line_instruction?.trim() || null,
    budget_text: raw.budget_text?.trim().slice(0, 200) || null,
    screening_questions: cleanList(raw.screening_questions),
    form_fields: cleanList(raw.form_fields),
    unreadable: cleanList(raw.unreadable.map(withoutGuess)),
  };

  // A name ending in "..." was cut off in the screenshot. It must not be used as if it were whole.
  for (const item of [result.company, result.contact_name, result.role]) {
    if (item.value && /(\.\.\.|…)\s*$/.test(item.value)) {
      item.confidence = Math.min(item.confidence, UNVERIFIED);
    }
  }

  // Models sometimes copy the owner's caption into a field, for example "Write me the message"
  // as the company. A value that is a whole line of the caption did not come from the post.
  const captionLines = new Set(
    (input.note ?? "")
      .split("\n")
      .map((line) => line.trim().toLowerCase())
      .filter(Boolean),
  );
  for (const key of ["company", "role", "contact_name"] as const) {
    const value = result[key].value?.trim().toLowerCase();
    if (value && captionLines.has(value)) result[key] = { value: null, confidence: 0 };
  }

  const email = result.contact_email;
  if (email.value && !EMAIL_PATTERN.test(email.value)) {
    email.confidence = Math.min(email.confidence, UNVERIFIED);
  }

  // With only text, everything the model read must be in that text. A value that is nowhere in
  // it was made up (the v1 evals caught an invented company and email), so it is dropped and
  // the user is asked instead. Names may differ in case or spacing; emails and codes may not.
  if (input.text && !input.images?.length) {
    const source = `${input.text}\n${input.note ?? ""}`;
    const loose = (t: string) => t.toLowerCase().replace(/\s+/g, " ");
    const looseSource = loose(source);
    const drop = { value: null, confidence: 0 };
    for (const key of ["company", "contact_name"] as const) {
      const value = result[key].value;
      if (!value || source.includes(value)) continue;
      if (looseSource.includes(loose(value))) {
        result[key].confidence = Math.min(result[key].confidence, UNVERIFIED);
      } else {
        result[key] = drop;
      }
    }
    if (email.value && !source.includes(email.value)) result.contact_email = drop;
    // The model sometimes skips an email that is plainly there. With exactly one address in
    // the post (not the caption), it is copied as it is; with several, the user picks.
    if (!result.contact_email.value && result.input_kind !== "other") {
      const found = [
        ...new Set(
          (input.text.match(/[^\s@<>()"',;:]+@[^\s@<>()"',;:]+\.[A-Za-z]{2,}/g) ?? []).map((e) =>
            e.replace(/\.+$/, ""),
          ),
        ),
      ].filter((e) => EMAIL_PATTERN.test(e));
      if (found.length === 1 && found[0]) {
        result.contact_email = { value: found[0], confidence: 0.9 };
      }
    }
    result.codes = result.codes.filter((c) => source.includes(c.value));
    // The budget must be copied from the post itself, not the caption or the model's sums.
    const budget = result.budget_text;
    if (budget && !loose(input.text).includes(loose(budget))) result.budget_text = null;
  }

  if (input.images?.length) {
    for (const item of [email, ...result.codes]) {
      if (item.value && hasLookalikes(item.value)) {
        item.confidence = Math.min(item.confidence, UNREADABLE_SCREENSHOT);
      }
    }
  }

  if (input.text && result.input_kind === "job_post") {
    for (const code of findAnnouncedCodes(input.text)) {
      if (!result.codes.some((c) => c.value === code.value)) {
        result.codes.push({ ...code, confidence: 1 });
      }
    }
  }

  if (result.input_kind === "general") {
    if (!result.context && input.text) result.context = input.text.slice(0, CONTEXT_LIMIT);
    if (result.channel === "form") result.channel = "chat";
  }

  const override = channelFromNote(input.note);
  if (override) {
    result.channel = override;
    result.channel_confidence = 1;
  }
  return result;
}

export async function extractJob(
  provider: AiProvider,
  model: string,
  input: ExtractInput,
): Promise<StructuredResult<JobExtraction>> {
  if (!input.text && !input.images?.length) throw new Error("extractJob needs text or images");
  const result = await provider.generateStructured({
    model,
    system: EXTRACT_SYSTEM,
    text: buildExtractText(input.text, input.note),
    ...(input.images ? { images: input.images } : {}),
    ...(input.thinking === undefined ? {} : { thinking: input.thinking }),
    schemaName: "job_extraction",
    schema: jobExtractionSchema,
  });
  return { ...result, data: normalizeExtraction(result.data, input) };
}
