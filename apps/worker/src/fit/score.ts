// Scores a job against the workspace's Ready, non-private proof library and saves a fit check.
import type { Logger } from "pino";
import { scoreFit } from "@applyvue/ai/pipeline/fit";
import type { AiProvider } from "@applyvue/ai/provider";
import { storedExtraction } from "@applyvue/core/capture";
import { matchTerms } from "@applyvue/core/matching";
import type { Db } from "../followups.js";

export interface FitScorerOptions {
  provider: AiProvider;
  model: string;
  logger: Logger;
  now?: () => Date;
}

/** How many matched projects the model sees. */
export const MATCHED_PROJECTS = 8;

/** A failure the user should see, in plain words. */
export class FitError extends Error {}

export const EMPTY_LIBRARY =
  "Add Ready facts or projects to your library first, so there's something to compare.";

/** Today's date (YYYY-MM-DD) in a timezone, falling back to UTC for unknown names. */
export function localDay(now: Date, timezone: string): string {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: timezone }).format(now);
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

export async function scoreJob(db: Db, jobId: string, options: FitScorerOptions): Promise<void> {
  const [row] = await db.query<{
    id: string;
    workspace_id: string;
    extraction: unknown;
    timezone: string | null;
  }>(
    `update public.jobs j set fit_status = 'scoring', fit_error = null
     where j.id = $1 and j.fit_status = 'pending'
     returning j.id, j.workspace_id, j.extraction,
       (select p.timezone from public.profiles p where p.user_id = j.created_by) as timezone`,
    [jobId],
  );
  if (!row) return; // Already scored, deleted, or taken by another job.
  const log = options.logger.child({ job: row.id });

  try {
    const job = storedExtraction(row.extraction);
    if (!job) throw new FitError("This job hasn't been read yet.");
    if (job.input_kind !== "job_post" && job.input_kind !== "recruiter_reply") {
      // Messages are not scored.
      await db.query(`update public.jobs set fit_status = null where id = $1`, [row.id]);
      return;
    }

    const [facts, projects, inputs] = await Promise.all([
      db.query<{ id: string; section: string; label: string; value: string }>(
        `select id, section, label, value from public.profile_facts
         where workspace_id = $1 and status = 'ready' and not is_private
         order by section, position limit 200`,
        [row.workspace_id],
      ),
      db.query<{
        id: string;
        title: string;
        built: string;
        result: string;
        stack: string[];
        tags: string[];
      }>(
        // The Ready projects that best match the job (full-text search, best first), so the
        // model compares against the relevant work rather than the whole portfolio.
        `select p.id, p.title, p.built, p.result, p.stack, p.tags
         from public.match_projects($1, $2, $3) m
         join public.portfolio_items p on p.id = m.project_id
         order by m.rank desc, p.position`,
        [row.workspace_id, matchTerms(job), MATCHED_PROJECTS],
      ),
      // What the user pasted, so the model sees the whole post (pay, unpaid tests, fees).
      db.query<{ text: string }>(
        `select text from public.job_inputs
         where job_id = $1 and kind = 'text' and text is not null
         order by position`,
        [row.id],
      ),
    ]);
    if (facts.length + projects.length === 0) throw new FitError(EMPTY_LIBRARY);

    const started = Date.now();
    let scored;
    try {
      scored = await scoreFit(options.provider, options.model, {
        job,
        facts,
        projects,
        today: localDay(options.now?.() ?? new Date(), row.timezone ?? "UTC"),
        ...(inputs.length ? { postText: inputs.map((i) => i.text).join("\n\n") } : {}),
      });
    } catch (error) {
      await db.query(
        `insert into public.ai_runs (workspace_id, task, model, latency_ms, status, error_kind)
         values ($1, 'fit', $2, $3, 'error', $4)`,
        [
          row.workspace_id,
          options.model,
          Date.now() - started,
          (error as { kind?: string }).kind ?? "unknown",
        ],
      );
      throw new FitError("Scoring failed on our side. Try again in a minute.");
    }
    const { result } = scored;
    await db.transaction(async (tx) => {
      await tx.query(
        `insert into public.ai_runs
           (workspace_id, task, model, input_tokens, output_tokens, cost_micro_usd, latency_ms, status)
         values ($1, 'fit', $2, $3, $4, $5, $6, 'ok')`,
        [
          row.workspace_id,
          scored.model,
          scored.usage.inputTokens,
          scored.usage.outputTokens,
          Math.round(scored.usage.costUsd * 1_000_000),
          scored.latencyMs,
        ],
      );
      await tx.query(
        `insert into public.fit_checks (workspace_id, job_id, score, verdict, reasons, red_flags, model)
         values ($1, $2, $3, $4, $5, $6, $7)`,
        [
          row.workspace_id,
          row.id,
          result.score,
          result.verdict,
          JSON.stringify(result.reasons),
          JSON.stringify(result.redFlags),
          scored.model,
        ],
      );
      await tx.query(`update public.jobs set fit_status = 'done' where id = $1`, [row.id]);
    });
    log.info({ score: result.score, verdict: result.verdict }, "fit scored");
  } catch (error) {
    const message =
      error instanceof FitError ? error.message : "Something went wrong while scoring this.";
    if (!(error instanceof FitError)) log.error({ err: error }, "fit scoring failed");
    await db.query(`update public.jobs set fit_status = 'failed', fit_error = $2 where id = $1`, [
      row.id,
      message.slice(0, 300),
    ]);
  }
}
