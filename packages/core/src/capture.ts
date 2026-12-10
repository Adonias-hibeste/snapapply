import { jobColumns } from "./jobRows.js";
import {
  CHANNELS,
  jobExtractionSchema,
  type Channel,
  type JobExtraction,
} from "./pipeline/schema.js";

/** What the review form lets the user correct after a capture is read. */
export interface CaptureEdits {
  kind: "application" | "message";
  role: string;
  company: string;
  contact: string;
  email: string;
  link: string;
  deadline: string;
  /** The budget as written, like "$30-45/hr"; empty for none. */
  budget: string;
  channel: Channel;
  requirements: string[];
  screeningQuestions: string[];
}

export const isChannel = (value: string): value is Channel =>
  (CHANNELS as readonly string[]).includes(value);

/** Below this the review form asks the user to check a field. */
export const CHECK_BELOW = 0.6;

/** The bot's full extraction kept in `jobs.extraction.job`, or null if there is none. */
export function storedExtraction(extraction: unknown): JobExtraction | null {
  const job = (extraction as { job?: unknown } | null)?.job;
  const parsed = jobExtractionSchema.safeParse(job);
  return parsed.success ? parsed.data : null;
}

/** The form's starting values. */
export function editsFrom(job: JobExtraction): CaptureEdits {
  return {
    kind:
      job.input_kind === "job_post" || job.input_kind === "recruiter_reply"
        ? "application"
        : "message",
    role: job.role.value ?? "",
    company: job.company.value ?? "",
    contact: job.contact_name.value ?? "",
    email: job.contact_email.value ?? "",
    link: job.source_url.value ?? "",
    deadline: job.deadline.value ?? "",
    budget: job.budget_text ?? "",
    channel: job.channel,
    requirements: job.requirements,
    screeningQuestions: job.screening_questions,
  };
}

/**
 * The extraction with the user's corrections. A field the user changed counts as certain; a
 * field left as read keeps the model's confidence. The rest of the extraction (codes, asks,
 * the message text) is kept.
 */
export function applyEdits(job: JobExtraction, edits: CaptureEdits): JobExtraction {
  const field = (current: JobExtraction["role"], value: string) => {
    const next = value.trim() || null;
    return next === current.value ? current : { value: next, confidence: 1 };
  };
  const wasApplication = job.input_kind === "job_post" || job.input_kind === "recruiter_reply";
  const inputKind =
    edits.kind === "application"
      ? wasApplication
        ? job.input_kind
        : "job_post"
      : wasApplication
        ? "general"
        : job.input_kind;
  return {
    ...job,
    input_kind: inputKind,
    role: field(job.role, edits.role),
    company: field(job.company, edits.company),
    contact_name: field(job.contact_name, edits.contact),
    contact_email: field(job.contact_email, edits.email),
    source_url: field(job.source_url, edits.link),
    deadline: field(job.deadline, edits.deadline),
    budget_text: edits.budget.trim().slice(0, 200) || null,
    channel: edits.channel,
    channel_confidence: edits.channel === job.channel ? job.channel_confidence : 1,
    requirements: edits.requirements,
    screening_questions: edits.screeningQuestions,
  };
}

/** The jobs columns to write after a review, the capture's note kept. */
export function reviewedColumns(job: JobExtraction, edits: CaptureEdits, note?: string) {
  // `source` says where the job came from; a review never changes it.
  const columns: Partial<ReturnType<typeof jobColumns>> = jobColumns(applyEdits(job, edits), note);
  delete columns.source;
  return columns as Omit<ReturnType<typeof jobColumns>, "source">;
}
