import { z } from "zod";

// Field order matters: the model writes the plan before the text.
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
});

export type DraftContent = z.infer<typeof draftSchema>;
