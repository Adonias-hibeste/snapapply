import type { SupabaseClient } from "@supabase/supabase-js";
import { isDeepStrictEqual } from "node:util";
import type { JobRecord, StatusEvent } from "@applyvue/core/repository";
import {
  draftColumns,
  jobColumns,
  recordFromRow,
  stageFor,
  type Stage,
  type WorkspaceChat,
} from "./applications.js";
import type { Database, Json } from "./database.types.js";

type Db = SupabaseClient<Database>;

/** A bot message from the old database that points at a job, so replies to it still work. */
export interface OldMessage {
  messageId: number;
  jobId: string;
}

export interface HistoryInput {
  records: JobRecord[];
  events: StatusEvent[];
  messages: OldMessage[];
}

export interface HistoryResult {
  jobs: number;
  alreadyThere: number;
  drafts: number;
  stageEvents: number;
  followups: number;
  messages: number;
  /** Records that would not read back exactly as they were (checked before anything is written). */
  mismatched: string[];
}

function check(what: string, error: { code?: string; message: string } | null): void {
  if (error) throw new Error(`${what} failed: ${error.code ?? error.message}`);
}

const json = (value: unknown) => value as NonNullable<Json>;

/** True when the record reads back from its v1 rows exactly as the bot stored it. */
export function roundTrips(record: JobRecord): boolean {
  const { stage, lostReason } = stageFor(record.status);
  const back = recordFromRow({
    id: record.id,
    stage,
    lost_reason: lostReason,
    sent_at: record.sentAt?.toISOString() ?? null,
    created_at: record.createdAt.toISOString(),
    job: { title: null, company: null, extraction: jobColumns(record.job, record.note).extraction },
    drafts: record.drafts.map((d, i) => ({
      ...draftColumns(d),
      version: i + 1,
      created_at: (d.createdAt ?? record.createdAt).toISOString(),
    })),
    followups: [],
  });
  const strip = (r: JobRecord) =>
    r.drafts.map((d) => ({ ...d, createdAt: undefined, quality: d.quality ?? [] }));
  return (
    isDeepStrictEqual(back.job, record.job) &&
    back.status === record.status &&
    (back.note ?? null) === (record.note ?? null) &&
    isDeepStrictEqual(
      JSON.parse(JSON.stringify(strip(back))),
      JSON.parse(JSON.stringify(strip(record))),
    )
  );
}

/**
 * Copies the old bot history into a v1 workspace, keeping the original dates. Each old job is
 * tagged with `imported_from`, so running it again only adds what is new. With `dryRun` it only
 * counts and checks.
 */
export async function importHistory(
  db: Db,
  link: WorkspaceChat,
  input: HistoryInput,
  options: { dryRun?: boolean } = {},
): Promise<HistoryResult> {
  const ws = link.workspaceId;
  const existing = await importedIds(db, ws);
  const todo = input.records.filter((r) => !existing.has(r.id));
  const result: HistoryResult = {
    jobs: 0,
    alreadyThere: input.records.length - todo.length,
    drafts: 0,
    stageEvents: 0,
    followups: 0,
    messages: 0,
    mismatched: todo.filter((r) => !roundTrips(r)).map((r) => r.id),
  };
  // Nothing is written if any record would come back different.
  if (options.dryRun || result.mismatched.length) {
    for (const r of todo) {
      result.jobs++;
      result.drafts += r.drafts.length;
      result.stageEvents += input.events.filter((e) => e.jobId === r.id).length;
      if (r.status === "sent" && r.followupDueAt) result.followups++;
    }
    result.messages = input.messages.filter((m) => todo.some((r) => r.id === m.jobId)).length;
    return result;
  }

  for (const record of todo) {
    const cols = jobColumns(record.job, record.note);
    const { data: job, error } = await db
      .from("jobs")
      .insert({
        ...cols,
        extraction: json({ ...cols.extraction, imported_from: record.id }),
        workspace_id: ws,
        created_by: link.userId,
        created_at: record.createdAt.toISOString(),
      })
      .select("id")
      .single();
    check("import job", error);
    const jobId = job?.id ?? "";

    const { stage, lostReason } = stageFor(record.status);
    const { data: app, error: appError } = await db
      .from("applications")
      .insert({
        workspace_id: ws,
        job_id: jobId,
        stage,
        lost_reason: lostReason,
        sent_at: stage === "drafted" ? null : (record.sentAt ?? record.createdAt).toISOString(),
        created_at: record.createdAt.toISOString(),
      })
      .select("id")
      .single();
    if (appError) {
      // Leave no job without its application, so a rerun imports it again.
      await db.from("jobs").delete().eq("id", jobId);
      check("import application", appError);
    }
    const applicationId = app?.id ?? "";
    result.jobs++;

    if (record.drafts.length) {
      const { error: draftError } = await db.from("drafts").insert(
        record.drafts.map((d, i) => {
          const c = draftColumns(d);
          return {
            ...c,
            content: json(c.content),
            quality: json(c.quality),
            workspace_id: ws,
            application_id: applicationId,
            version: i + 1,
            created_at: (d.createdAt ?? record.createdAt).toISOString(),
          };
        }),
      );
      check("import drafts", draftError);
      result.drafts += record.drafts.length;
    }

    const events = input.events
      .filter((e) => e.jobId === record.id)
      .sort((a, b) => a.at.getTime() - b.at.getTime());
    if (events.length) {
      let from: Stage = "drafted";
      const rows = events.map((e) => {
        const to = stageFor(e.to).stage;
        const row = {
          workspace_id: ws,
          application_id: applicationId,
          from_stage: from,
          to_stage: to,
          source: "bot",
          at: e.at.toISOString(),
        };
        from = to;
        return row;
      });
      check("import stage events", (await db.from("stage_events").insert(rows)).error);
      result.stageEvents += rows.length;
    }

    // A pending reminder carries over; the worker sends it once the chat is linked.
    if (record.status === "sent" && record.followupDueAt) {
      const { error: followupError } = await db.from("followups").insert({
        workspace_id: ws,
        application_id: applicationId,
        sequence: 1,
        due_at: record.followupDueAt.toISOString(),
        status: record.followupPromptedAt ? "prompted" : "scheduled",
      });
      check("import follow-up", followupError);
      result.followups++;
    }
  }

  // Message links for every imported job, this run's and earlier ones.
  const map = await importedApplications(db, ws);
  const links = input.messages
    .filter((m) => map.has(m.jobId))
    .map((m) => ({
      chat_id: link.chatId,
      message_id: m.messageId,
      workspace_id: ws,
      application_id: map.get(m.jobId) ?? "",
    }));
  for (let i = 0; i < links.length; i += 500) {
    const { error: linkError } = await db
      .from("telegram_messages")
      .upsert(links.slice(i, i + 500), {
        onConflict: "chat_id,message_id",
        ignoreDuplicates: true,
      });
    check("import message links", linkError);
  }
  result.messages = links.length;
  return result;
}

async function importedIds(db: Db, ws: string): Promise<Set<string>> {
  return new Set((await importedApplications(db, ws)).keys());
}

/** Old job id to new application id, for jobs imported earlier. */
async function importedApplications(db: Db, ws: string): Promise<Map<string, string>> {
  const { data, error } = await db
    .from("jobs")
    .select("imported:extraction->>imported_from, applications(id)")
    .eq("workspace_id", ws)
    .not("extraction->>imported_from", "is", null);
  check("list imported jobs", error);
  const rows = (data ?? []) as unknown as { imported: string; applications: { id: string }[] }[];
  return new Map(
    rows.flatMap((r) => (r.applications[0] ? [[r.imported, r.applications[0].id] as const] : [])),
  );
}
