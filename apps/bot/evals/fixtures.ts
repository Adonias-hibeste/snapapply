import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { CHANNELS } from "@applyvue/core/pipeline/schema";

const fixtureSchema = z.object({
  id: z.string(),
  text: z.string(),
  note: z.string().optional(),
  expected: z.object({
    input_kind: z.enum(["job_post", "recruiter_reply", "other"]),
    channel: z.enum(CHANNELS),
    company: z.string().nullable(),
    role: z.string().nullable(),
    contact_name: z.string().nullable(),
    contact_email: z.string().nullable(),
    codes: z.array(z.string()),
    screening_questions: z.number().optional(),
  }),
});

export type Fixture = z.infer<typeof fixtureSchema>;

const DIR = join(import.meta.dirname, "fixtures");

export function loadFixtures(): Fixture[] {
  return readdirSync(DIR)
    .filter((name) => name.endsWith(".json"))
    .sort()
    .map((name) => fixtureSchema.parse(JSON.parse(readFileSync(join(DIR, name), "utf8"))));
}
