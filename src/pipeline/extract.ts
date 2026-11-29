import type { AiProvider, ImageInput, StructuredResult } from "../ai/provider.js";
import { channelFromNote } from "./channel.js";
import { buildExtractText, EXTRACT_SYSTEM } from "./extractPrompt.js";
import { jobExtractionSchema, type ExtractedField, type JobExtraction } from "./schema.js";

export interface ExtractInput {
  text?: string;
  images?: ImageInput[];
  note?: string;
  thinking?: boolean;
}

export const EMAIL_PATTERN = /^[^\s@<>()]+@[^\s@<>()]+\.[A-Za-z]{2,}$/;
const UNVERIFIED = 0.3;
const UNREADABLE_SCREENSHOT = 0.5;

// Vision models confidently mix up 0/O and 1/l/I, so their own confidence can't be trusted here.
const LOOKALIKE_PAIR = /[01][OolI]|[OolI][01]/;

export function hasLookalikes(value: string): boolean {
  const mixed = /\d/.test(value) && /[A-Za-z]/.test(value);
  return LOOKALIKE_PAIR.test(value) || (mixed && /[0O1lI]/.test(value) && !value.includes("@"));
}

const ANNOUNCED_CODE =
  /\b(?:[Cc]ode|CODE|[Ww]ord|[Kk]eyword)\b[ \t:]*(?:is[ \t]+)?["'“]?([A-Z0-9][A-Za-z0-9-]{3,})/g;

// A missed code word sinks an application, so pasted text is also searched without the model.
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

const cleanList = (list: string[]): string[] => list.map((s) => s.trim()).filter(Boolean);

export function normalizeExtraction(raw: JobExtraction, input: ExtractInput): JobExtraction {
  const result: JobExtraction = {
    ...raw,
    role: cleanField(raw.role),
    company: cleanField(raw.company),
    contact_name: cleanField(raw.contact_name),
    contact_email: cleanField(raw.contact_email),
    source_url: cleanField(raw.source_url),
    deadline: cleanField(raw.deadline),
    channel_confidence: clamp(raw.channel_confidence),
    requirements: cleanList(raw.requirements),
    asks: cleanList(raw.asks),
    codes: raw.codes
      .map((c) => ({ ...c, value: c.value.trim(), confidence: clamp(c.confidence) }))
      // Handles, links and addresses say where to apply. They are not code words.
      .filter((c) => c.value !== "" && !/^@|:\/\/|\S@\S/.test(c.value)),
    first_line_instruction: raw.first_line_instruction?.trim() || null,
    screening_questions: cleanList(raw.screening_questions),
    form_fields: cleanList(raw.form_fields),
    unreadable: cleanList(raw.unreadable),
  };

  const email = result.contact_email;
  if (email.value && !EMAIL_PATTERN.test(email.value)) {
    email.confidence = Math.min(email.confidence, UNVERIFIED);
  }

  // With pasted text we can prove whether a value was copied exactly; screenshots can't be checked.
  if (input.text && !input.images?.length) {
    const source = `${input.text}\n${input.note ?? ""}`;
    for (const item of [result.company, result.contact_name, email, ...result.codes]) {
      if (item.value && !source.includes(item.value)) {
        item.confidence = Math.min(item.confidence, UNVERIFIED);
      }
    }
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
