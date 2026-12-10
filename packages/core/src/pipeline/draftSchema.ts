import { z } from "zod";

export const draftSchema = z.object({
  plan: z.object({
    proof_ids: z.array(z.string()),
    must_include: z.array(z.string()),
    tone: z.string(),
  }),
  subject: z.string().nullable(),
  body: z.string(),
  form_answers: z.array(z.object({ number: z.number(), question: z.string(), answer: z.string() })),
  claims: z.array(z.object({ text: z.string(), fact_ids: z.array(z.string()) })),
  gaps: z.array(z.string()),
  fit_score: z.number().nullable(),
  fit_reasons: z.array(z.string()),
});

// Drafts saved before the fit score existed have no fit fields.
export const storedDraftSchema = draftSchema.extend({
  fit_score: z.number().nullable().default(null),
  fit_reasons: z.array(z.string()).default([]),
});

export type DraftContent = z.infer<typeof draftSchema>;
