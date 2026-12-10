// Reads a job captured on the web (pasted text, a link, screenshots) into the job's extraction.
// The user checks the fields afterwards; nothing is drafted or added to the tracker here.
import type { Logger } from "pino";
import { extractJob } from "@applyvue/ai/pipeline/extract";
import type { AiProvider, ImageInput } from "@applyvue/ai/provider";
import { sniffImage } from "@applyvue/core/images";
import { jobColumns } from "@applyvue/core/jobRows";
import type { JobExtraction } from "@applyvue/core/pipeline/schema";
import type { Db } from "../followups.js";
import { htmlToText } from "../sources/html.js";
import { safeFetch } from "../sources/safeFetch.js";

export interface CaptureReaderOptions {
  provider: AiProvider;
  model: string;
  /** Downloads a screenshot from the private "captures" bucket. */
  downloadFile: (path: string) => Promise<Uint8Array>;
  logger: Logger;
}

interface InputRow {
  kind: "text" | "url" | "image";
  text: string | null;
  url: string | null;
  storage_path: string | null;
}

/** A failure the user should see, in plain words. */
export class CaptureError extends Error {}

export const CAPTURE_TEXT_LIMIT = 30_000;
const MIN_TEXT = 20;

/** The text of a job page. Login walls and blocked sites become a plain message. */
async function pageText(url: string): Promise<string> {
  let page;
  try {
    page = await safeFetch(url);
  } catch {
    throw new CaptureError(
      "Couldn't open that link. Sites like LinkedIn and Upwork need you to be signed in: paste the post's text or add a screenshot instead.",
    );
  }
  const { title, text } = htmlToText(page.body, page.url);
  if (text.length < MIN_TEXT * 5) {
    throw new CaptureError(
      "That page has almost no text (it may need a sign-in). Paste the post's text or add a screenshot instead.",
    );
  }
  return `Page: ${page.url}\n${title}\n${text}`;
}

/** What the user gave, as text and images for the model. */
export async function captureInput(
  inputs: InputRow[],
  downloadFile: CaptureReaderOptions["downloadFile"],
): Promise<{ text: string; images: ImageInput[]; link: string | null }> {
  const parts: string[] = [];
  const images: ImageInput[] = [];
  let link: string | null = null;
  for (const input of inputs) {
    if (input.kind === "text" && input.text) parts.push(input.text);
    if (input.kind === "url" && input.url) {
      link ??= input.url;
      parts.push(await pageText(input.url));
    }
    if (input.kind === "image" && input.storage_path) {
      const data = await downloadFile(input.storage_path);
      const mediaType = sniffImage(data);
      if (!mediaType) throw new CaptureError("One of the screenshots is not an image we can read.");
      images.push({ mediaType, data: Buffer.from(data) });
    }
  }
  const text = parts.join("\n\n").slice(0, CAPTURE_TEXT_LIMIT);
  if (text.trim().length < MIN_TEXT && images.length === 0) {
    throw new CaptureError("There's not enough here to read. Paste the whole post.");
  }
  return { text, images, link };
}

/** The link the user gave stands in for one the post itself does not show. */
export function withLink(job: JobExtraction, link: string | null): JobExtraction {
  if (!link || job.source_url.value) return job;
  return { ...job, source_url: { value: link, confidence: 1 } };
}

export async function readCapture(
  db: Db,
  jobId: string,
  options: CaptureReaderOptions,
): Promise<void> {
  const [row] = await db.query<{ id: string; workspace_id: string }>(
    `update public.jobs set capture_status = 'reading', capture_error = null
     where id = $1 and capture_status = 'pending'
     returning id, workspace_id`,
    [jobId],
  );
  if (!row) return; // Already read, deleted, or taken by another job.
  const log = options.logger.child({ job: row.id });

  try {
    const inputs = await db.query<InputRow>(
      `select kind, text, url, storage_path from public.job_inputs
       where job_id = $1 order by position`,
      [row.id],
    );
    const input = await captureInput(inputs, options.downloadFile);

    const started = Date.now();
    let result;
    try {
      result = await extractJob(options.provider, options.model, {
        ...(input.text ? { text: input.text } : {}),
        ...(input.images.length ? { images: input.images } : {}),
      });
    } catch (error) {
      await db.query(
        `insert into public.ai_runs (workspace_id, task, model, latency_ms, status, error_kind)
         values ($1, 'extract', $2, $3, 'error', $4)`,
        [
          row.workspace_id,
          options.model,
          Date.now() - started,
          (error as { kind?: string }).kind ?? "unknown",
        ],
      );
      throw new CaptureError("Reading failed on our side. Try again in a minute.");
    }
    await db.query(
      `insert into public.ai_runs
         (workspace_id, task, model, input_tokens, output_tokens, cost_micro_usd, latency_ms, status)
       values ($1, 'extract', $2, $3, $4, $5, $6, 'ok')`,
      [
        row.workspace_id,
        result.model,
        result.usage.inputTokens,
        result.usage.outputTokens,
        Math.round(result.usage.costUsd * 1_000_000),
        result.latencyMs,
      ],
    );

    const cols = jobColumns(withLink(result.data, input.link));
    await db.query(
      `update public.jobs
       set title = $2, company = $3, screening_questions = $4, deadline = $5, language = $6,
           extraction = $7, capture_status = 'done', capture_error = null,
           fit_status = case when $8 then 'pending'::public.fit_status else fit_status end,
           budget_type = $9, budget_min_minor = $10, budget_max_minor = $11, budget_currency = $12
       where id = $1`,
      [
        row.id,
        cols.title,
        cols.company,
        cols.screening_questions,
        cols.deadline,
        cols.language,
        JSON.stringify(cols.extraction),
        // Job posts are scored next; messages are not.
        cols.extraction.kind === "application",
        cols.budget_type,
        cols.budget_min_minor,
        cols.budget_max_minor,
        cols.budget_currency,
      ],
    );
    log.info(
      { images: input.images.length, kind: result.data.input_kind, latencyMs: result.latencyMs },
      "capture read",
    );
  } catch (error) {
    const message =
      error instanceof CaptureError ? error.message : "Something went wrong while reading this.";
    if (!(error instanceof CaptureError)) log.error({ err: error }, "capture read failed");
    await db.query(
      `update public.jobs set capture_status = 'failed', capture_error = $2 where id = $1`,
      [row.id, message.slice(0, 300)],
    );
  }
}
