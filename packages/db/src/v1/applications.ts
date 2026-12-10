import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { DraftKind } from "@applyvue/core/pipeline/channelSpecs";
import { storedDraftSchema } from "@applyvue/core/pipeline/draftSchema";
import {
  CHANNELS,
  jobExtractionSchema,
  type Channel,
  type JobExtraction,
} from "@applyvue/core/pipeline/schema";
import {
  DEFAULT_SETTINGS,
  type AiCall,
  type JobPatch,
  type JobRecord,
  type JobStatus,
  type Repository,
  type Settings,
  type StatusEvent,
  type StoredDraft,
} from "@applyvue/core/repository";
import type { Database, Json } from "./database.types.js";

type Db = SupabaseClient<Database>;
export type Stage = Database["public"]["Enums"]["application_stage"];

const DAY_MS = 24 * 60 * 60 * 1000;
const OPEN_FOLLOWUPS = ["scheduled", "snoozed", "prompted"] as const;

// The bot's statuses and the web app's stages. "offer" is a win; "rejected" and "no_reply" are
// both lost, told apart by the reason.
export const NO_REPLY = "No reply";
export const REJECTED = "Rejected";

export function stageFor(status: JobStatus): { stage: Stage; lostReason: string | null } {
  switch (status) {
    case "offer":
      return { stage: "won", lostReason: null };
    case "rejected":
      return { stage: "lost", lostReason: REJECTED };
    case "no_reply":
      return { stage: "lost", lostReason: NO_REPLY };
    default:
      return { stage: status, lostReason: null };
  }
}

export function statusFor(stage: Stage, lostReason: string | null): JobStatus {
  switch (stage) {
    case "viewed":
      return "sent";
    case "won":
      return "offer";
    case "lost":
      return lostReason === NO_REPLY ? "no_reply" : "rejected";
    default:
      return stage;
  }
}

const DRAFT_LABELS: Record<DraftKind, string> = {
  application: "Application",
  followup: "Follow-up",
  reply: "Reply",
  general: "Message",
};

/** A date the database accepts, or null: extractions hold whatever the post said. */
function isoDate(value: string | null): string | null {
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

/** The drafts row content: the web app's fields, plus the bot's full draft under `draft`. */
export function draftColumns(draft: StoredDraft) {
  return {
    kind: draft.kind,
    channel: draft.channel,
    instruction: draft.instruction ?? null,
    quality: draft.quality ?? [],
    content: {
      label: DRAFT_LABELS[draft.kind],
      subject: draft.content.subject,
      body: draft.content.body,
      answers: draft.content.form_answers.map(({ question, answer }) => ({ question, answer })),
      gaps: draft.content.gaps,
      unresolved: draft.unresolved ?? [],
      draft: draft.content,
      opening: draft.opening,
      incoming: draft.incoming ?? null,
    },
  };
}

const text = z.string().nullable().catch(null);
const list = z.array(z.string()).catch([]);

// Drafts written by the web app (or the demo seed) have no `draft`; they are rebuilt from the
// fields the web shows.
const draftContent = z.object({
  subject: text,
  body: z.string().catch(""),
  answers: z.array(z.object({ question: z.string(), answer: z.string() })).catch([]),
  gaps: list,
  unresolved: list,
  draft: storedDraftSchema.optional().catch(undefined),
  opening: z.string().catch(""),
  incoming: text,
});

const extractionDetails = z.object({
  kind: z.enum(["application", "message"]).catch("application"),
  contact: text,
  email: text,
  link: text,
  context: text,
  requirements: list,
  note: text,
  job: jobExtractionSchema.optional().catch(undefined),
});

const field = (value: string | null) => ({ value, confidence: value ? 1 : 0 });

interface Row {
  id: string;
  stage: Stage;
  lost_reason: string | null;
  sent_at: string | null;
  created_at: string;
  job: { title: string | null; company: string | null; extraction: unknown };
  drafts: {
    version: number;
    kind: string;
    channel: string;
    content: unknown;
    quality: unknown;
    instruction: string | null;
    created_at: string;
  }[];
  followups: { sequence: number; due_at: string; status: string; updated_at: string }[];
}

const COLUMNS =
  "id, stage, lost_reason, sent_at, created_at, job:jobs!inner(title, company, extraction), drafts(version, kind, channel, content, quality, instruction, created_at), followups(sequence, due_at, status, updated_at)";

const isChannel = (value: string): value is Channel =>
  (CHANNELS as readonly string[]).includes(value);
const isKind = (value: string): value is DraftKind => value in DRAFT_LABELS;
const qualitySchema = z
  .array(z.object({ name: z.string(), state: z.enum(["passed", "fixed", "failed", "not run"]) }))
  .catch([]);

export function recordFromRow(row: Row): JobRecord {
  const details = extractionDetails.parse(row.job.extraction ?? {});
  const drafts = [...row.drafts].sort((a, b) => a.version - b.version);
  const lastChannel = drafts.at(-1)?.channel ?? "chat";
  const job: JobExtraction = details.job ?? {
    input_kind: details.kind === "message" ? "general" : "job_post",
    message_text: null,
    context: details.context,
    role: field(row.job.title),
    company: field(row.job.company),
    contact_name: field(details.contact),
    contact_email: field(details.email),
    contact_phone: field(null),
    source_url: field(details.link),
    deadline: field(null),
    channel: isChannel(lastChannel) ? lastChannel : "chat",
    channel_confidence: 1,
    requirements: details.requirements,
    asks: [],
    codes: [],
    first_line_instruction: null,
    screening_questions: [],
    form_fields: [],
    language: "en",
    unreadable: [],
  };

  const open = row.followups.filter((f) => f.status === "scheduled" || f.status === "snoozed");
  const prompted = row.followups.filter((f) => f.status === "prompted");
  const time = (value: string) => new Date(value).getTime();
  return {
    id: row.id,
    job,
    note: details.note ?? undefined,
    drafts: drafts.map((d): StoredDraft => {
      const c = draftContent.parse(d.content ?? {});
      return {
        kind: isKind(d.kind) ? d.kind : "general",
        channel: isChannel(d.channel) ? d.channel : "chat",
        content: c.draft ?? {
          plan: { proof_ids: [], must_include: [], tone: "neutral" },
          subject: c.subject,
          body: c.body,
          form_answers: c.answers.map((a, i) => ({ number: i + 1, ...a })),
          claims: [],
          gaps: c.gaps,
          fit_score: null,
          fit_reasons: [],
        },
        opening: c.opening,
        incoming: c.incoming ?? undefined,
        instruction: d.instruction ?? undefined,
        unresolved: c.unresolved,
        quality: qualitySchema.parse(d.quality),
        createdAt: new Date(d.created_at),
      };
    }),
    status: statusFor(row.stage, row.lost_reason),
    createdAt: new Date(row.created_at),
    sentAt: row.sent_at ? new Date(row.sent_at) : null,
    followupDueAt: open.length ? new Date(Math.min(...open.map((f) => time(f.due_at)))) : null,
    followupPromptedAt: prompted.length
      ? new Date(Math.max(...prompted.map((f) => time(f.updated_at))))
      : null,
  };
}

function check(what: string, error: { code?: string; message: string } | null): void {
  if (error) throw new Error(`${what} failed: ${error.code ?? error.message}`);
}

export interface WorkspaceChat {
  workspaceId: string;
  userId: string;
  chatId: number;
}

/**
 * The bot's storage on the v1 schema, for one workspace and the Telegram chat linked to it.
 * Each job the bot handles is a job plus one application; its id is the application's id.
 * Uses the secret key, so every query is scoped to the workspace by hand.
 */
export class V1Repository implements Repository {
  constructor(
    private readonly db: Db,
    private readonly link: WorkspaceChat,
    private readonly now: () => Date = () => new Date(),
  ) {}

  private get ws(): string {
    return this.link.workspaceId;
  }

  async createJob(job: JobExtraction, note?: string): Promise<JobRecord> {
    const { data: jobRow, error } = await this.db
      .from("jobs")
      .insert({ ...jobColumns(job, note), workspace_id: this.ws, created_by: this.link.userId })
      .select("id")
      .single();
    check("create job", error);
    const { data: app, error: appError } = await this.db
      .from("applications")
      .insert({ workspace_id: this.ws, job_id: jobRow?.id ?? "" })
      .select("id")
      .single();
    check("create application", appError);
    const record = await this.getJob(app?.id ?? "");
    if (!record) throw new Error("create application failed: not found after insert");
    return record;
  }

  async getJob(id: string): Promise<JobRecord | undefined> {
    if (!z.uuid().safeParse(id).success) return undefined;
    const { data, error } = await this.db
      .from("applications")
      .select(COLUMNS)
      .eq("workspace_id", this.ws)
      .eq("id", id)
      .maybeSingle();
    check("get application", error);
    return data ? recordFromRow(data) : undefined;
  }

  async recentJobs(limit: number): Promise<JobRecord[]> {
    const { data, error } = await this.db
      .from("applications")
      .select(COLUMNS)
      .eq("workspace_id", this.ws)
      .order("created_at", { ascending: false })
      .limit(limit);
    check("list applications", error);
    return (data as unknown as Row[]).map(recordFromRow);
  }

  async updateJob(id: string, patch: JobPatch): Promise<void> {
    const current = await this.getJob(id);
    if (!current) return;
    if (patch.status && patch.status !== current.status) {
      // The database function moves the stage, logs it and schedules or cancels follow-ups,
      // the same way the web app does. The patch's follow-up fields are then already handled.
      const { stage, lostReason } = stageFor(patch.status);
      const { error } = await this.db.rpc("set_application_stage", {
        application_id: id,
        stage,
        ...(lostReason ? { lost_reason: lostReason } : {}),
      });
      check("set stage", error);
      return;
    }
    if (patch.followupDueAt === null) {
      const { error } = await this.db
        .from("followups")
        .update({ status: "cancelled" })
        .eq("workspace_id", this.ws)
        .eq("application_id", id)
        .in("status", [...OPEN_FOLLOWUPS]);
      check("cancel follow-ups", error);
    } else if (patch.followupDueAt) {
      await this.snooze(id, patch.followupDueAt);
    }
    // sentAt and followupPromptedAt are kept by the database and the worker.
  }

  private async snooze(id: string, due: Date): Promise<void> {
    const { data, error } = await this.db
      .from("followups")
      .select("id, sequence, status")
      .eq("workspace_id", this.ws)
      .eq("application_id", id)
      .order("sequence", { ascending: true });
    check("list follow-ups", error);
    const rows = data ?? [];
    const next = rows.find((f) => (OPEN_FOLLOWUPS as readonly string[]).includes(f.status));
    if (next) {
      const days = Math.ceil((due.getTime() - this.now().getTime()) / DAY_MS);
      const result = await this.db.rpc("snooze_followup", {
        followup_id: next.id,
        days: Math.min(30, Math.max(1, days)),
      });
      check("snooze follow-up", result.error);
      return;
    }
    // Every reminder was cancelled: start a new one.
    const sequence = Math.max(0, ...rows.map((f) => f.sequence)) + 1;
    const { error: insertError } = await this.db.from("followups").insert({
      workspace_id: this.ws,
      application_id: id,
      sequence,
      due_at: due.toISOString(),
    });
    check("add follow-up", insertError);
  }

  async addDraft(jobId: string, draft: StoredDraft): Promise<number> {
    const counted = await this.db
      .from("drafts")
      .select("id", { count: "exact", head: true })
      .eq("workspace_id", this.ws)
      .eq("application_id", jobId);
    check("count drafts", counted.error);
    const index = counted.count ?? 0;
    const columns = draftColumns(draft);
    const { error } = await this.db.from("drafts").insert({
      ...columns,
      // Plain JSON already; the casts only drop the TypeScript interfaces.
      content: columns.content as unknown as NonNullable<Json>,
      quality: columns.quality as unknown as NonNullable<Json>,
      workspace_id: this.ws,
      application_id: jobId,
      version: index + 1,
    });
    check("save draft", error);
    return index;
  }

  async lastOpening(): Promise<string | undefined> {
    const { data, error } = await this.db
      .from("drafts")
      .select("content")
      .eq("workspace_id", this.ws)
      .order("created_at", { ascending: false })
      .limit(1);
    check("last opening", error);
    const opening = draftContent.parse(data?.[0]?.content ?? {}).opening;
    return opening || undefined;
  }

  async linkMessage(messageId: number, jobId: string): Promise<void> {
    const { error } = await this.db.from("telegram_messages").upsert(
      {
        chat_id: this.link.chatId,
        message_id: messageId,
        workspace_id: this.ws,
        application_id: jobId,
      },
      { onConflict: "chat_id,message_id" },
    );
    check("link message", error);
  }

  async jobIdByMessage(messageId: number): Promise<string | undefined> {
    const { data, error } = await this.db
      .from("telegram_messages")
      .select("application_id")
      .eq("chat_id", this.link.chatId)
      .eq("message_id", messageId)
      .eq("workspace_id", this.ws)
      .maybeSingle();
    check("find message", error);
    return data?.application_id ?? undefined;
  }

  async sentJobs(): Promise<JobRecord[]> {
    const { data, error } = await this.db
      .from("applications")
      .select(COLUMNS)
      .eq("workspace_id", this.ws)
      .in("stage", ["sent", "viewed"])
      .order("sent_at", { ascending: true });
    check("list sent applications", error);
    return (data as unknown as Row[]).map(recordFromRow);
  }

  async statusEvents(): Promise<StatusEvent[]> {
    const [events, apps] = await Promise.all([
      this.db
        .from("stage_events")
        .select("application_id, to_stage, at")
        .eq("workspace_id", this.ws),
      this.db.from("applications").select("id, lost_reason").eq("workspace_id", this.ws),
    ]);
    check("list stage events", events.error);
    check("list applications", apps.error);
    // Events keep no reason, so a lost event takes the application's current one.
    const reasons = new Map((apps.data ?? []).map((a) => [a.id, a.lost_reason]));
    return (events.data ?? []).map((e) => ({
      jobId: e.application_id,
      to: statusFor(e.to_stage, reasons.get(e.application_id) ?? null),
      at: new Date(e.at),
    }));
  }

  async getSettings(): Promise<Settings> {
    const [settings, profile] = await Promise.all([
      this.db
        .from("workspace_settings")
        .select("followup_days, connection_note_limit, default_tone")
        .eq("workspace_id", this.ws)
        .maybeSingle(),
      this.db
        .from("profiles")
        .select("timezone")
        .eq("workspace_id", this.ws)
        .eq("user_id", this.link.userId)
        .maybeSingle(),
    ]);
    check("read settings", settings.error);
    check("read profile", profile.error);
    return {
      followupDays: settings.data?.followup_days[0] ?? DEFAULT_SETTINGS.followupDays,
      connectionNoteLimit:
        settings.data?.connection_note_limit ?? DEFAULT_SETTINGS.connectionNoteLimit,
      defaultTone: settings.data?.default_tone ?? DEFAULT_SETTINGS.defaultTone,
      timezone: profile.data?.timezone ?? DEFAULT_SETTINGS.timezone,
      // The worker sends reminders on the v1 schema; the bot's daily run is not used.
      followupsLastRun: null,
    };
  }

  async updateSettings(patch: Partial<Settings>): Promise<void> {
    const row: Database["public"]["Tables"]["workspace_settings"]["Update"] = {};
    if (patch.followupDays !== undefined) {
      // v1 keeps a series of reminders; the bot's setting is the first one.
      const { data, error } = await this.db
        .from("workspace_settings")
        .select("followup_days")
        .eq("workspace_id", this.ws)
        .maybeSingle();
      check("read settings", error);
      const first = patch.followupDays;
      row.followup_days = [
        first,
        ...(data?.followup_days ?? [5, 10]).slice(1).filter((d) => d > first),
      ];
    }
    if (patch.connectionNoteLimit !== undefined)
      row.connection_note_limit = patch.connectionNoteLimit;
    if (patch.defaultTone !== undefined) row.default_tone = patch.defaultTone;
    if (Object.keys(row).length) {
      const { error } = await this.db
        .from("workspace_settings")
        .update(row)
        .eq("workspace_id", this.ws);
      check("save settings", error);
    }
    if (patch.timezone !== undefined) {
      const { error } = await this.db
        .from("profiles")
        .update({ timezone: patch.timezone })
        .eq("workspace_id", this.ws)
        .eq("user_id", this.link.userId);
      check("save timezone", error);
    }
  }

  async recordAiCall(call: AiCall): Promise<void> {
    const { error } = await this.db.from("ai_runs").insert({
      workspace_id: this.ws,
      task: call.stage,
      model: call.model,
      input_tokens: call.inputTokens,
      output_tokens: call.outputTokens,
      cost_micro_usd: Math.round(call.costUsd * 1_000_000),
      // The bot's call log has no timing.
      latency_ms: 0,
      status: "ok",
    });
    check("record model call", error);
  }

  async costSince(since: Date): Promise<number> {
    const { data, error } = await this.db
      .from("ai_runs")
      .select("cost_micro_usd")
      .eq("workspace_id", this.ws)
      .gte("created_at", since.toISOString());
    check("sum cost", error);
    return (data ?? []).reduce((sum, r) => sum + r.cost_micro_usd, 0) / 1_000_000;
  }
}

/** The workspace a Telegram chat is linked to, or null. */
export async function findChatLink(db: Db, chatId: number): Promise<WorkspaceChat | null> {
  const { data, error } = await db
    .from("telegram_links")
    .select("workspace_id, user_id")
    .eq("chat_id", chatId)
    .maybeSingle();
  check("telegram_links lookup", error);
  return data ? { workspaceId: data.workspace_id, userId: data.user_id, chatId } : null;
}

/**
 * The bot's repository during the cut-over: the v1 schema once the owner's chat is linked to an
 * account on the web, the old database until then. The link is looked up at most once a minute.
 */
export class LinkedRepository implements Repository {
  private checkedAt = -Infinity;
  private linked: V1Repository | null = null;

  constructor(
    private readonly fallback: Repository,
    private readonly db: Db,
    private readonly chatId: number,
    private readonly onError: (error: unknown) => void = () => undefined,
    private readonly clock: () => number = Date.now,
  ) {}

  /** True when the v1 schema is in use, so the old reminder run must stay off. */
  async usesV1(): Promise<boolean> {
    return (await this.current()) !== this.fallback;
  }

  private async current(): Promise<Repository> {
    if (this.clock() - this.checkedAt >= 60_000) {
      try {
        const link = await findChatLink(this.db, this.chatId);
        this.linked = link ? new V1Repository(this.db, link) : null;
        this.checkedAt = this.clock();
      } catch (error) {
        // Keep the last answer: switching stores on a network blip would split the history.
        this.onError(error);
      }
    }
    return this.linked ?? this.fallback;
  }

  async createJob(job: JobExtraction, note?: string) {
    return (await this.current()).createJob(job, note);
  }
  async getJob(id: string) {
    return (await this.current()).getJob(id);
  }
  async recentJobs(limit: number) {
    return (await this.current()).recentJobs(limit);
  }
  async updateJob(id: string, patch: JobPatch) {
    return (await this.current()).updateJob(id, patch);
  }
  async addDraft(jobId: string, draft: StoredDraft) {
    return (await this.current()).addDraft(jobId, draft);
  }
  async lastOpening() {
    return (await this.current()).lastOpening();
  }
  async linkMessage(messageId: number, jobId: string) {
    return (await this.current()).linkMessage(messageId, jobId);
  }
  async jobIdByMessage(messageId: number) {
    return (await this.current()).jobIdByMessage(messageId);
  }
  async sentJobs() {
    return (await this.current()).sentJobs();
  }
  async statusEvents() {
    return (await this.current()).statusEvents();
  }
  async getSettings() {
    return (await this.current()).getSettings();
  }
  async updateSettings(patch: Partial<Settings>) {
    return (await this.current()).updateSettings(patch);
  }
  async recordAiCall(call: AiCall) {
    return (await this.current()).recordAiCall(call);
  }
  async costSince(since: Date) {
    return (await this.current()).costSince(since);
  }
}
