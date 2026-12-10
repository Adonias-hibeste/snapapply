// Reads one knowledge source (CV, website, pasted or Telegram text) and writes suggestions for
// the user to accept or dismiss. Nothing here writes facts or projects.
import { createHash } from "node:crypto";
import type { Logger } from "pino";
import type { AiProvider } from "@applyvue/ai/provider";
import {
  normalize,
  suggestFromSource,
  SOURCE_TEXT_LIMIT,
  type SourceSuggestions,
  type SuggestedProject,
} from "@applyvue/ai/library/suggest";
import type { Db, Notify } from "../followups.js";
import { htmlToText, projectPages } from "./html.js";
import { FetchRefused, safeFetch } from "./safeFetch.js";

export interface SourceReaderOptions {
  provider: AiProvider;
  model: string;
  /** Downloads a file from the private "knowledge" bucket. */
  downloadFile: (path: string) => Promise<Uint8Array>;
  /** Extracts the text of a PDF. */
  pdfText: (data: Uint8Array) => Promise<string>;
  notify?: Notify | undefined;
  appUrl?: string | undefined;
  logger: Logger;
}

interface SourceRow {
  id: string;
  workspace_id: string;
  kind: "cv" | "website" | "text" | "telegram";
  url: string | null;
  storage_path: string | null;
  body: string | null;
  content_hash: string | null;
  reply_chat_id: string | null;
}

/** A failure the user should see, in plain words. */
export class SourceError extends Error {}

const hash = (text: string) => createHash("sha256").update(text).digest("hex");

async function websiteText(url: string): Promise<string> {
  const first = await safeFetch(url);
  const page = htmlToText(first.body, first.url);
  const parts = [`Page: ${first.url}\n${page.title}\n${page.text}`];
  let size = parts[0]?.length ?? 0;
  for (const link of projectPages(page.links, first.url)) {
    if (size > SOURCE_TEXT_LIMIT) break;
    try {
      const sub = await safeFetch(link);
      const text = htmlToText(sub.body, sub.url);
      parts.push(`Page: ${sub.url}\n${text.title}\n${text.text}`);
      size += parts.at(-1)?.length ?? 0;
    } catch {
      // A broken project page should not stop the main page from being read.
    }
  }
  return parts.join("\n\n").slice(0, SOURCE_TEXT_LIMIT);
}

async function sourceText(row: SourceRow, options: SourceReaderOptions): Promise<string> {
  if (row.kind === "website" && row.url) {
    try {
      return await websiteText(row.url);
    } catch (error) {
      if (error instanceof FetchRefused) throw new SourceError(error.message);
      throw new SourceError("The site could not be reached. Check the address and try again.");
    }
  }
  if (row.kind === "cv" && row.storage_path) {
    const data = await options.downloadFile(row.storage_path);
    // A PDF starts with "%PDF-". Anything else is refused before the PDF reader sees it.
    if (Buffer.from(data.subarray(0, 5)).toString("latin1") !== "%PDF-") {
      throw new SourceError("That file is not a PDF.");
    }
    const text = await options.pdfText(data);
    if (text.trim().length < 50) {
      throw new SourceError(
        "No text found in the PDF. If it is a scanned image, export it from your CV editor as a PDF with text.",
      );
    }
    return text.slice(0, SOURCE_TEXT_LIMIT);
  }
  if (row.body) return row.body.slice(0, SOURCE_TEXT_LIMIT);
  throw new SourceError("This source has nothing to read.");
}

interface ExistingProject {
  id: string;
  title: string;
  built: string;
  problem: string;
  result: string;
  role: string;
  client: string;
  period: string;
  stack: string[];
  tags: string[];
  links: { url: string }[];
}

const FILLABLE = ["built", "problem", "result", "role", "client", "period"] as const;

/**
 * A suggested project that matches an existing one by name only fills in what that project
 * lacks. If it adds nothing, it is not suggested.
 */
export function fillsGaps(
  existing: ExistingProject,
  suggested: SuggestedProject,
): Partial<SuggestedProject> | null {
  const patch: Partial<SuggestedProject> = {};
  for (const key of FILLABLE) {
    if (!existing[key].trim() && suggested[key].trim()) patch[key] = suggested[key];
  }
  const known = new Set(existing.links.map((l) => l.url));
  const links = suggested.links.filter((l) => !known.has(l.url));
  if (links.length) patch.links = links;
  const stack = suggested.stack.filter(
    (s) => !existing.stack.some((e) => e.toLowerCase() === s.toLowerCase()),
  );
  if (stack.length) patch.stack = stack;
  if (existing.tags.length === 0 && suggested.tags.length) patch.tags = suggested.tags;
  return Object.keys(patch).length
    ? { ...patch, title: existing.title, evidence: suggested.evidence }
    : null;
}

export async function readSource(
  db: Db,
  sourceId: string,
  options: SourceReaderOptions,
): Promise<void> {
  const [row] = await db.query<SourceRow>(
    `update public.knowledge_sources set status = 'reading', error = null
     where id = $1 and status = 'pending'
     returning id, workspace_id, kind, url, storage_path, body, content_hash, reply_chat_id`,
    [sourceId],
  );
  if (!row) return; // Already read, deleted, or taken by another job.
  const log = options.logger.child({ source: row.id, kind: row.kind });

  try {
    const text = await sourceText(row, options);
    const contentHash = hash(text);
    if (row.content_hash === contentHash) {
      await db.query(
        `update public.knowledge_sources set status = 'done', read_at = now(), error = $2 where id = $1`,
        [row.id, "No changes since the last read."],
      );
      log.info("source unchanged");
      return;
    }

    const [projects, facts] = await Promise.all([
      db.query<ExistingProject>(
        `select id, title, built, problem, result, role, client, period, stack, tags, links
         from public.portfolio_items where workspace_id = $1`,
        [row.workspace_id],
      ),
      db.query<{ section: string; value: string }>(
        `select section, value from public.profile_facts where workspace_id = $1`,
        [row.workspace_id],
      ),
    ]);

    const started = Date.now();
    let result;
    try {
      result = await suggestFromSource(options.provider, options.model, {
        text,
        kind: row.kind === "telegram" ? "text" : row.kind,
        existing: {
          projectTitles: projects.map((p) => p.title),
          factValues: facts.map((f) => f.value),
        },
      });
    } catch (error) {
      await db.query(
        `insert into public.ai_runs (workspace_id, task, model, latency_ms, status, error_kind)
         values ($1, 'read_source', $2, $3, 'error', $4)`,
        [
          row.workspace_id,
          options.model,
          Date.now() - started,
          (error as { kind?: string }).kind ?? "unknown",
        ],
      );
      throw new SourceError("Reading failed on our side. Try again in a minute.");
    }
    await db.query(
      `insert into public.ai_runs
         (workspace_id, task, model, input_tokens, output_tokens, cost_micro_usd, latency_ms, status)
       values ($1, 'read_source', $2, $3, $4, $5, $6, 'ok')`,
      [
        row.workspace_id,
        result.model,
        result.usage.inputTokens,
        result.usage.outputTokens,
        Math.round(result.usage.costUsd * 1_000_000),
        result.latencyMs,
      ],
    );

    const rows = toSuggestionRows(result.suggestions, projects, facts);
    const counts = await db.transaction(async (tx) => {
      // Reading again replaces this source's open suggestions; decided ones stay as history.
      await tx.query(`delete from public.suggestions where source_id = $1 and status = 'open'`, [
        row.id,
      ]);
      for (const s of rows) {
        await tx.query(
          `insert into public.suggestions (workspace_id, source_id, kind, target_project_id, payload, evidence)
           values ($1, $2, $3, $4, $5, $6)`,
          [row.workspace_id, row.id, s.kind, s.target, JSON.stringify(s.payload), s.evidence],
        );
      }
      await tx.query(
        `update public.knowledge_sources
         set status = 'done', read_at = now(), content_hash = $2, error = null where id = $1`,
        [row.id, contentHash],
      );
      return {
        projects: rows.filter((s) => s.kind === "project").length,
        facts: rows.filter((s) => s.kind === "fact").length,
      };
    });
    log.info({ ...counts, dropped: result.dropped }, "source read");

    if (row.reply_chat_id && options.notify) {
      const total = counts.projects + counts.facts;
      const what = [
        counts.projects
          ? `${String(counts.projects)} ${counts.projects === 1 ? "project" : "projects"}`
          : "",
        counts.facts ? `${String(counts.facts)} ${counts.facts === 1 ? "fact" : "facts"}` : "",
      ]
        .filter(Boolean)
        .join(" and ");
      await options.notify({
        chatId: row.reply_chat_id,
        text: total
          ? `Read it. ${what} to review in your library. Nothing is used until you accept it.`
          : "Read it, but found nothing new for your library.",
        url: options.appUrl
          ? new URL("/app/library/sources", options.appUrl).toString()
          : undefined,
      });
    }
  } catch (error) {
    const message =
      error instanceof SourceError ? error.message : "Something went wrong while reading this.";
    if (!(error instanceof SourceError)) log.error({ err: error }, "source read failed");
    await db.query(
      `update public.knowledge_sources set status = 'failed', error = $2 where id = $1`,
      [row.id, message.slice(0, 500)],
    );
    if (row.reply_chat_id && options.notify) {
      await options.notify({ chatId: row.reply_chat_id, text: `Couldn't read that: ${message}` });
    }
  }
}

interface SuggestionRow {
  kind: "project" | "fact";
  target: string | null;
  payload: object;
  evidence: string;
}

export function toSuggestionRows(
  suggestions: SourceSuggestions,
  projects: ExistingProject[],
  facts: { section: string; value: string }[],
): SuggestionRow[] {
  const rows: SuggestionRow[] = [];
  const byTitle = new Map(projects.map((p) => [normalize(p.title), p]));
  const seenProjects = new Set<string>();
  for (const p of suggestions.projects) {
    const name = normalize(p.title);
    if (seenProjects.has(name)) continue;
    seenProjects.add(name);
    const existing = byTitle.get(name);
    if (existing) {
      const patch = fillsGaps(existing, p);
      if (patch) {
        rows.push({ kind: "project", target: existing.id, payload: patch, evidence: p.evidence });
      }
      continue;
    }
    const { evidence, ...payload } = p;
    rows.push({ kind: "project", target: null, payload, evidence });
  }
  const known = new Set(facts.map((f) => `${f.section}|${normalize(f.value)}`));
  for (const f of suggestions.facts) {
    const id = `${f.section}|${normalize(f.value)}`;
    if (known.has(id)) continue;
    known.add(id);
    const { evidence, ...payload } = f;
    rows.push({ kind: "fact", target: null, payload, evidence });
  }
  return rows;
}
