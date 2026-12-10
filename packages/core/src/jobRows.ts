import type { JobExtraction } from "./pipeline/schema.js";
import { CURRENCIES, parseBudget } from "./budget.js";

// How an extraction is stored in a v1 `jobs` row. Shared by the bot (through the db package)
// and the worker, which writes rows with plain SQL.

/** A date the database accepts, or null: extractions hold whatever the post said. */
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** YYYY-MM-DD when the date is real, else null. */
function day(year: number, month: number, date: number): string | null {
  const d = new Date(Date.UTC(year, month - 1, date));
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== date) {
    return null;
  }
  return d.toISOString().slice(0, 10);
}

/**
 * A deadline as YYYY-MM-DD. Models often copy the post's wording ("November 30, 2026",
 * "30 Nov 2026"), so written English dates are converted too. Dates like 03/04/2026 are left
 * out: they mean different days in different countries. Anything without a year is null.
 */
export function isoDate(value: string | null): string | null {
  const text =
    value
      ?.trim()
      .toLowerCase()
      .replace(/(\d)(st|nd|rd|th)\b/g, "$1") ?? "";
  if (!text) return null;
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(text);
  if (m) return day(Number(m[1]), Number(m[2]), Number(m[3]));
  const month = (name: string) => MONTHS.indexOf(name.slice(0, 3)) + 1;
  // "November 30, 2026", "Nov 30 2026"
  m = /^([a-z]{3,9})\.? (\d{1,2}),? (\d{4})$/.exec(text);
  if (m?.[1] && month(m[1]) > 0) return day(Number(m[3]), month(m[1]), Number(m[2]));
  // "30 November 2026", "30 Nov, 2026"
  m = /^(\d{1,2}) ([a-z]{3,9})\.?,? (\d{4})$/.exec(text);
  if (m?.[2] && month(m[2]) > 0) return day(Number(m[3]), month(m[2]), Number(m[1]));
  return null;
}

/**
 * The jobs row for an extraction. The top of `extraction` is what the web app shows
 * (records.ts JobDetails); `job` keeps the bot's full extraction so it reads back unchanged.
 */
/** The jobs.budget_* columns, in minor units (cents), from the post's own budget text. */
export function budgetColumns(text: string | null) {
  const b = parseBudget(text);
  const minor = (v: number | null) => (v === null ? null : Math.round(v * 100));
  return {
    budget_type: b?.type ?? null,
    budget_min_minor: b ? minor(b.min) : null,
    budget_max_minor: b ? minor(b.max) : null,
    budget_currency: b?.currency && CURRENCIES.includes(b.currency) ? b.currency : null,
  };
}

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
    ...budgetColumns(job.budget_text),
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
