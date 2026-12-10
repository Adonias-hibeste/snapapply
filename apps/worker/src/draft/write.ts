// Writes a proposal for an application with the same draft, check and fix pipeline the bot uses.
// The profile is built only from this workspace's library (Ready facts, the projects that best
// match the job, its voice profile): never from the owner's profile files.
import type { Logger } from "pino";
import { generateDraft } from "@applyvue/ai/pipeline/draft";
import type { AiProvider } from "@applyvue/ai/provider";
import { storedExtraction } from "@applyvue/core/capture";
import { docSchema, docToText } from "@applyvue/core/documents";
import { draftColumns } from "@applyvue/core/draftRows";
import type { DraftContent } from "@applyvue/core/pipeline/draftSchema";
import { DraftContent as StoredDraft } from "@applyvue/core/records";
import {
  FACT_SECTIONS,
  libraryToProfile,
  type LibraryFact,
  type LibraryProject,
  type ProjectLink,
} from "@applyvue/core/library";
import { matchTerms } from "@applyvue/core/matching";
import type { DraftKind } from "@applyvue/core/pipeline/channelSpecs";
import { CHANNELS, type Channel } from "@applyvue/core/pipeline/schema";
import { DEFAULT_BANNED } from "@applyvue/core/profile/defaultBanned";
import type { LoadedProfile } from "@applyvue/core/profile/store";
import { MAX_VOICE_SAMPLES, parseVoiceProfile, styleFromVoice } from "@applyvue/core/voice";
import type { Db } from "../followups.js";

export interface DraftWriterOptions {
  provider: AiProvider;
  draftModel: string;
  checkModel: string;
  logger: Logger;
}

/** How many matched projects the drafter may use as proof. */
export const PROOF_PROJECTS = 6;

/** A failure the user should see, in plain words. */
export class DraftError extends Error {}

export const NO_FACTS =
  "Add Ready facts about you to your library first, so the draft has something true to say.";

const isSection = (s: string): s is LibraryFact["section"] =>
  (FACT_SECTIONS as readonly string[]).includes(s);
const TONES = new Set(["warm", "formal", "confident"]);
const isChannel = (c: string | null): c is Channel =>
  c !== null && (CHANNELS as readonly string[]).includes(c);

interface ProjectRow {
  key: string | null;
  title: string;
  status: LibraryProject["status"];
  built: string;
  problem: string;
  result: string;
  role: string;
  client: string;
  period: string;
  stack: string[];
  tags: string[];
  links: unknown;
}

function projectFromRow(row: ProjectRow): LibraryProject {
  const links = Array.isArray(row.links)
    ? (row.links as Partial<ProjectLink>[]).flatMap((l) =>
        typeof l.url === "string"
          ? [{ label: typeof l.label === "string" ? l.label : "", url: l.url }]
          : [],
      )
    : [];
  return { ...row, key: row.key ?? row.title, links };
}

/** The drafter's profile for one workspace, from its own rows only. */
export async function workspaceProfile(
  db: Db,
  workspaceId: string,
  terms: string[],
): Promise<LoadedProfile> {
  const [facts, projects, voice, samples] = await Promise.all([
    db.query<Omit<LibraryFact, "isPrivate"> & { is_private: boolean }>(
      `select key, section, grouping, label, value, status, is_private, position
       from public.profile_facts where workspace_id = $1 order by section, position limit 400`,
      [workspaceId],
    ),
    db.query<ProjectRow>(
      // The Ready projects that best match the job, so the draft cites the relevant work.
      `select p.key, p.title, p.status, p.built, p.problem, p.result, p.role, p.client, p.period,
              p.stack, p.tags, p.links
       from public.match_projects($1, $2, $3) m
       join public.portfolio_items p on p.id = m.project_id
       order by m.rank desc, p.position`,
      [workspaceId, terms, PROOF_PROJECTS],
    ),
    db.query<{ profile: unknown; built_at: string | null }>(
      `select profile, built_at from public.voice_profiles where workspace_id = $1`,
      [workspaceId],
    ),
    db.query<{ channel: string; body: string }>(
      `select channel, body from public.voice_samples where workspace_id = $1
       order by created_at desc limit $2`,
      [workspaceId, MAX_VOICE_SAMPLES],
    ),
  ]);
  const library = libraryToProfile(
    facts.map(({ is_private, ...f }) => ({
      ...f,
      section: isSection(f.section) ? f.section : "other",
      isPrivate: is_private,
    })),
    projects.map(projectFromRow),
  );
  // A voice profile counts once it has been built (then edited or not).
  const built = voice[0]?.built_at ? parseVoiceProfile(voice[0].profile) : null;
  return {
    ...library,
    banned: [...new Set([...DEFAULT_BANNED, ...(built?.avoidPhrases ?? [])])],
    style: built ? styleFromVoice(built, samples) : { rules: [], samples: [], guide: "" },
  };
}

/**
 * The message a follow-up builds on: the newest application or reply draft, with the text as the
 * user last edited it in the proposal editor when there is one.
 */
async function sentMessage(
  db: Db,
  applicationId: string,
): Promise<{ content: DraftContent; channel: string } | undefined> {
  const [draft] = await db.query<{ content: unknown; channel: string }>(
    `select content, channel from public.drafts
     where application_id = $1 and kind in ('application', 'reply')
     order by version desc limit 1`,
    [applicationId],
  );
  // Saved drafts keep the record shape (subject, body, answers); the prompt needs only those.
  const parsed = draft ? StoredDraft.safeParse(draft.content) : undefined;
  if (!draft || !parsed?.success || !parsed.data.body) return undefined;
  const [doc] = await db.query<{ subject: string | null; content: unknown }>(
    `select subject, content from public.documents
     where application_id = $1 and kind = 'proposal' limit 1`,
    [applicationId],
  );
  const edited = doc ? docSchema.safeParse(doc.content) : undefined;
  const stored = parsed.data;
  return {
    channel: draft.channel,
    content: {
      plan: { proof_ids: [], must_include: [], tone: "" },
      subject: (edited?.success ? doc?.subject : null) ?? stored.subject,
      body: edited?.success ? docToText(edited.data) : stored.body,
      form_answers: stored.answers.map((a, i) => ({ number: i + 1, ...a })),
      claims: [],
      gaps: [],
      fit_score: null,
      fit_reasons: [],
    },
  };
}

export async function writeDraft(
  db: Db,
  applicationId: string,
  options: DraftWriterOptions,
): Promise<void> {
  const [row] = await db.query<{
    id: string;
    workspace_id: string;
    draft_channel: string | null;
    draft_instruction: string | null;
    draft_kind: string | null;
    extraction: unknown;
    note: string | null;
  }>(
    `update public.applications a set draft_status = 'drafting', draft_error = null
     where a.id = $1 and a.draft_status = 'pending'
     returning a.id, a.workspace_id, a.draft_channel, a.draft_instruction, a.draft_kind,
       (select j.extraction from public.jobs j where j.id = a.job_id) as extraction,
       (select j.extraction->>'note' from public.jobs j where j.id = a.job_id) as note`,
    [applicationId],
  );
  if (!row) return; // Already written, deleted, or taken by another job.
  const log = options.logger.child({ application: row.id });

  try {
    const job = storedExtraction(row.extraction);
    if (!job) throw new DraftError("This job hasn't been read yet.");
    // A follow-up builds on what was sent; a recruiter's message gets a reply; everything else
    // gets an application.
    const previous = row.draft_kind === "followup" ? await sentMessage(db, row.id) : undefined;
    if (row.draft_kind === "followup" && !previous) {
      throw new DraftError("Write and send the first message before a follow-up.");
    }
    const kind: DraftKind = previous
      ? "followup"
      : job.input_kind === "recruiter_reply"
        ? "reply"
        : "application";
    const channel = isChannel(row.draft_channel)
      ? row.draft_channel
      : previous && isChannel(previous.channel)
        ? previous.channel
        : job.channel;

    const profile = await workspaceProfile(db, row.workspace_id, matchTerms(job));
    if (profile.profile.facts.length === 0) throw new DraftError(NO_FACTS);
    const [settings] = await db.query<{ connection_note_limit: number; default_tone: string }>(
      `select connection_note_limit, default_tone from public.workspace_settings
       where workspace_id = $1`,
      [row.workspace_id],
    );
    const [last] = await db.query<{ opening: string | null }>(
      `select content->>'opening' as opening from public.drafts
       where workspace_id = $1 order by created_at desc limit 1`,
      [row.workspace_id],
    );
    const tone =
      settings && TONES.has(settings.default_tone) ? `Use a ${settings.default_tone} tone.` : "";

    const started = Date.now();
    let result;
    try {
      result = await generateDraft(
        {
          provider: options.provider,
          draftModel: options.draftModel,
          checkModel: options.checkModel,
          connectionNoteLimit: settings?.connection_note_limit ?? 200,
        },
        {
          job,
          kind,
          channel,
          profile,
          note: [row.note, tone].filter(Boolean).join("\n") || undefined,
          instruction: row.draft_instruction ?? undefined,
          previous: previous?.content,
          previousOpening: last?.opening ?? undefined,
          incoming: kind === "reply" ? (job.message_text ?? undefined) : undefined,
        },
      );
    } catch (error) {
      await db.query(
        `insert into public.ai_runs (workspace_id, task, model, latency_ms, status, error_kind)
         values ($1, 'draft', $2, $3, 'error', $4)`,
        [
          row.workspace_id,
          options.draftModel,
          Date.now() - started,
          (error as { kind?: string }).kind ?? "unknown",
        ],
      );
      throw new DraftError("Writing failed on our side. Try again in a minute.");
    }

    const columns = draftColumns({
      kind,
      channel,
      content: result.content,
      opening: result.opening,
      instruction: row.draft_instruction ?? undefined,
      unresolved: result.unresolved,
      quality: result.quality,
      incoming: kind === "reply" ? (job.message_text ?? undefined) : undefined,
    });
    await db.transaction(async (tx) => {
      await tx.query(
        `insert into public.ai_runs
           (workspace_id, task, model, input_tokens, output_tokens, cost_micro_usd, latency_ms, status)
         values ($1, 'draft', $2, $3, $4, $5, $6, 'ok')`,
        [
          row.workspace_id,
          options.draftModel,
          result.usage.inputTokens,
          result.usage.outputTokens,
          Math.round(result.usage.costUsd * 1_000_000),
          Date.now() - started,
        ],
      );
      await tx.query(
        `insert into public.drafts
           (workspace_id, application_id, version, kind, channel, content, quality, instruction, model)
         values ($1, $2,
           (select coalesce(max(version), 0) + 1 from public.drafts where application_id = $2),
           $3, $4, $5, $6, $7, $8)`,
        [
          row.workspace_id,
          row.id,
          columns.kind,
          columns.channel,
          JSON.stringify(columns.content),
          JSON.stringify(columns.quality),
          columns.instruction,
          options.draftModel,
        ],
      );
      await tx.query(
        `update public.applications set draft_status = 'done', draft_kind = null where id = $1`,
        [row.id],
      );
    });
    log.info(
      { rounds: result.rounds, unresolved: result.unresolved.length, channel, kind },
      "draft written",
    );
  } catch (error) {
    const message =
      error instanceof DraftError ? error.message : "Something went wrong while writing this.";
    if (!(error instanceof DraftError)) log.error({ err: error }, "drafting failed");
    await db.query(
      `update public.applications set draft_status = 'failed', draft_error = $2, draft_kind = null
       where id = $1`,
      [row.id, message.slice(0, 300)],
    );
  }
}
