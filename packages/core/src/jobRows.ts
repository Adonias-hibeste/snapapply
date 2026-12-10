import type { JobExtraction } from "./pipeline/schema.js";

// How an extraction is stored in a v1 `jobs` row. Shared by the bot (through the db package)
// and the worker, which writes rows with plain SQL.

/** A date the database accepts, or null: extractions hold whatever the post said. */
export function isoDate(value: string | null): string | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  return Number.isNaN(Date.parse(value)) ? null : value;
}

/**
 * The jobs row for an extraction. The top of `extraction` is what the web app shows
 * (records.ts JobDetails); `job` keeps the bot's full extraction so it reads back unchanged.
 */
export function jobColumns(job: JobExtraction, note?: string) {
  const kind =
    job.input_kind === "job_post" || job.input_kind === "recruiter_reply"
      ? "application"
      : "message";
  return {
    source: "telegram" as const,
    title: job.role.value,
    company: job.company.value,
    screening_questions: job.screening_questions,
    deadline: isoDate(job.deadline.value),
    language: job.language || null,
    extraction: {
      kind,
      contact: job.contact_name.value,
      email: job.contact_email.value,
      phone: job.contact_phone.value,
      link: job.source_url.value,
      request: kind === "message" ? (note ?? null) : null,
      context: job.context,
      requirements: job.requirements,
      codes: job.codes.map(({ value, instruction }) => ({ value, instruction })),
      note: note ?? null,
      job,
    },
  };
}
