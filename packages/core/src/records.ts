import { z } from "zod";

// Shapes of the JSON columns in the v1 schema. Reading is forgiving: a missing or malformed field
// falls back to an empty value, so one odd row never breaks a page.

const text = z.string().nullable().catch(null);
const list = z.array(z.string()).catch([]);

// drafts.content
export const DraftContent = z.object({
  label: z.string().catch(""),
  subject: text.default(null),
  body: z.string().catch(""),
  answers: z.array(z.object({ question: z.string(), answer: z.string() })).catch([]),
  // Gaps and unresolved points are shown to the owner only, never put in the draft.
  gaps: list.default([]),
  unresolved: list.default([]),
});
export type DraftContent = z.infer<typeof DraftContent>;

export const CHECK_STATES = ["passed", "fixed", "failed", "not run"] as const;
export type CheckState = (typeof CHECK_STATES)[number];

// drafts.quality
export const QualityChecks = z
  .array(z.object({ name: z.string(), state: z.enum(CHECK_STATES).catch("not run") }))
  .catch([]);
export type QualityChecks = z.infer<typeof QualityChecks>;

// The parts of jobs.extraction the app shows. The full extraction keeps more.
export const JobDetails = z.object({
  kind: z.enum(["application", "message"]).catch("application"),
  contact: text.default(null),
  email: text.default(null),
  phone: text.default(null),
  link: text.default(null),
  // What the owner asked for when the input was not a job post.
  request: text.default(null),
  context: text.default(null),
  requirements: list.default([]),
  codes: z.array(z.object({ value: z.string(), instruction: z.string() })).catch([]),
});
export type JobDetails = z.infer<typeof JobDetails>;

// fit_checks.reasons: "+ reason" counts for the job, "- reason" against.
export const FitReasons = list;

export function parseRecord<T>(schema: z.ZodType<T>, value: unknown): T {
  return schema.parse(value ?? {});
}
