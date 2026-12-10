import { z } from "zod";

export const CHANNELS = [
  "linkedin_note",
  "linkedin_message",
  "email",
  "upwork",
  "chat",
  "form",
] as const;

export type Channel = (typeof CHANNELS)[number];

const field = z.object({ value: z.string().nullable(), confidence: z.number() });

export const jobExtractionSchema = z.object({
  input_kind: z.enum(["job_post", "recruiter_reply", "general", "other"]),
  message_text: z.string().nullable(),
  // What a screenshot or text shows when it is not a job post, for example a profile.
  context: z.string().nullable().default(null),
  role: field,
  company: field,
  contact_name: field,
  contact_email: field,
  // Older saved jobs have no phone, so reading them must still work.
  contact_phone: field.default({ value: null, confidence: 0 }),
  source_url: field,
  deadline: field,
  // The pay or budget exactly as the post writes it; packages/core/src/budget.ts reads the
  // numbers. Older saved jobs have none.
  budget_text: z.string().nullable().default(null),
  channel: z.enum(CHANNELS),
  channel_confidence: z.number(),
  requirements: z.array(z.string()),
  asks: z.array(z.string()),
  codes: z.array(z.object({ value: z.string(), instruction: z.string(), confidence: z.number() })),
  first_line_instruction: z.string().nullable(),
  screening_questions: z.array(z.string()),
  form_fields: z.array(z.string()),
  language: z.string(),
  unreadable: z.array(z.string()),
});

export type JobExtraction = z.infer<typeof jobExtractionSchema>;
export type ExtractedField = z.infer<typeof field>;
