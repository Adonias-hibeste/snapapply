import { z } from "zod";
import { storedDraftSchema } from "@applyvue/core/pipeline/draftSchema";
import { CHANNELS, jobExtractionSchema, type JobExtraction } from "@applyvue/core/pipeline/schema";
import type { Db } from "./client.js";
import {
  STATUSES,
  type AiCall,
  type JobPatch,
  type JobRecord,
  type Repository,
  type Settings,
  type StatusEvent,
  type StoredDraft,
} from "@applyvue/core/repository";

const date = z
  .string()
  .nullable()
  .transform((value) => (value ? new Date(value) : null));

const draftRow = z.object({
  version: z.number(),
  kind: z.enum(["application", "followup", "reply", "general"]),
  channel: z.enum(CHANNELS),
  content: storedDraftSchema,
  opening: z.string().nullable(),
  incoming: z.string().nullable(),
  instruction: z.string().nullable(),
  unresolved_notes: z.array(z.string()),
  checks: z
    .array(z.object({ name: z.string(), state: z.enum(["passed", "fixed", "failed", "not run"]) }))
    .nullable()
    .optional(),
  created_at: z.string().optional(),
});

const jobRow = z.object({
  id: z.string(),
  extraction: jobExtractionSchema,
  notes: z.string().nullable(),
  status: z.enum(STATUSES),
  created_at: z.string(),
  sent_at: date,
  followup_due_at: date,
  followup_prompted_at: date,
  drafts: z.array(draftRow),
});

const settingsRow = z.object({
  followup_days: z.number(),
  connection_note_limit: z.number(),
  default_tone: z.string(),
  timezone: z.string(),
  followups_last_run: z.string().nullable(),
});

const JOB_COLUMNS =
  "id, extraction, notes, status, created_at, sent_at, followup_due_at, followup_prompted_at, drafts(version, kind, channel, content, opening, incoming, instruction, unresolved_notes, checks, created_at)";

function check(what: string, error: { message: string } | null): void {
  if (error) throw new Error(`${what} failed: ${error.message}`);
}

function toRecord(row: unknown): JobRecord {
  const job = jobRow.parse(row);
  return {
    id: job.id,
    job: job.extraction,
    note: job.notes ?? undefined,
    drafts: [...job.drafts]
      .sort((a, b) => a.version - b.version)
      .map((d) => ({
        kind: d.kind,
        channel: d.channel,
        content: d.content,
        opening: d.opening ?? "",
        incoming: d.incoming ?? undefined,
        instruction: d.instruction ?? undefined,
        unresolved: d.unresolved_notes,
        quality: d.checks ?? undefined,
        createdAt: d.created_at ? new Date(d.created_at) : undefined,
      })),
    status: job.status,
    createdAt: new Date(job.created_at),
    sentAt: job.sent_at,
    followupDueAt: job.followup_due_at,
    followupPromptedAt: job.followup_prompted_at,
  };
}

const jobColumns = (job: JobExtraction) => ({
  company: job.company.value,
  role: job.role.value,
  channel: job.channel,
  contact_name: job.contact_name.value,
  contact_email: job.contact_email.value,
  source_url: job.source_url.value,
  extraction: job,
});

export class SupabaseRepository implements Repository {
  constructor(private readonly db: Db) {}

  async createJob(job: JobExtraction, note?: string): Promise<JobRecord> {
    const { data, error } = await this.db
      .from("jobs")
      .insert({ ...jobColumns(job), notes: note ?? null })
      .select(JOB_COLUMNS)
      .single();
    check("create job", error);
    return toRecord(data);
  }

  async getJob(id: string): Promise<JobRecord | undefined> {
    if (!z.uuid().safeParse(id).success) return undefined;
    const { data, error } = await this.db
      .from("jobs")
      .select(JOB_COLUMNS)
      .eq("id", id)
      .maybeSingle();
    check("get job", error);
    return data ? toRecord(data) : undefined;
  }

  async recentJobs(limit: number): Promise<JobRecord[]> {
    const { data, error } = await this.db
      .from("jobs")
      .select(JOB_COLUMNS)
      .order("created_at", { ascending: false })
      .limit(limit);
    check("list jobs", error);
    return (data ?? []).map(toRecord);
  }

  async updateJob(id: string, patch: JobPatch): Promise<void> {
    const current = await this.getJob(id);
    if (!current) return;
    const row: Record<string, unknown> = {};
    if (patch.status) row.status = patch.status;
    if (patch.sentAt) row.sent_at = patch.sentAt.toISOString();
    if (patch.followupDueAt !== undefined) {
      row.followup_due_at = patch.followupDueAt?.toISOString() ?? null;
    }
    if (patch.followupPromptedAt !== undefined) {
      row.followup_prompted_at = patch.followupPromptedAt?.toISOString() ?? null;
    }
    const { error } = await this.db.from("jobs").update(row).eq("id", id);
    check("update job", error);
    if (patch.status && patch.status !== current.status) {
      const event = { job_id: id, from_status: current.status, to_status: patch.status };
      check("record status", (await this.db.from("status_events").insert(event)).error);
    }
  }

  async addDraft(jobId: string, draft: StoredDraft): Promise<number> {
    const counted = await this.db
      .from("drafts")
      .select("id", { count: "exact", head: true })
      .eq("job_id", jobId);
    check("count drafts", counted.error);
    const index = counted.count ?? 0;
    const { error } = await this.db.from("drafts").insert({
      job_id: jobId,
      version: index + 1,
      kind: draft.kind,
      channel: draft.channel,
      subject: draft.content.subject,
      body: draft.content.body,
      content: draft.content,
      plan: draft.content.plan,
      claims: draft.content.claims,
      opening: draft.opening,
      incoming: draft.incoming ?? null,
      instruction: draft.instruction ?? null,
      unresolved_notes: draft.unresolved ?? [],
      checks: draft.quality ?? null,
    });
    check("save draft", error);
    return index;
  }

  async lastOpening(): Promise<string | undefined> {
    const { data, error } = await this.db
      .from("drafts")
      .select("opening")
      .order("created_at", { ascending: false })
      .limit(1);
    check("last opening", error);
    return (
      z.array(z.object({ opening: z.string().nullable() })).parse(data)[0]?.opening ?? undefined
    );
  }

  async linkMessage(messageId: number, jobId: string): Promise<void> {
    const { error } = await this.db
      .from("messages")
      .upsert(
        { telegram_message_id: messageId, job_id: jobId, direction: "out" },
        { onConflict: "telegram_message_id" },
      );
    check("link message", error);
  }

  async jobIdByMessage(messageId: number): Promise<string | undefined> {
    const { data, error } = await this.db
      .from("messages")
      .select("job_id")
      .eq("telegram_message_id", messageId)
      .maybeSingle();
    check("find message", error);
    return z.object({ job_id: z.string().nullable() }).nullable().parse(data)?.job_id ?? undefined;
  }

  async sentJobs(): Promise<JobRecord[]> {
    const { data, error } = await this.db
      .from("jobs")
      .select(JOB_COLUMNS)
      .eq("status", "sent")
      .order("sent_at", { ascending: true });
    check("list sent jobs", error);
    return (data ?? []).map(toRecord);
  }

  async statusEvents(): Promise<StatusEvent[]> {
    const { data, error } = await this.db.from("status_events").select("job_id, to_status, at");
    check("list status events", error);
    return z
      .array(z.object({ job_id: z.string(), to_status: z.enum(STATUSES), at: z.string() }))
      .parse(data)
      .map((e) => ({ jobId: e.job_id, to: e.to_status, at: new Date(e.at) }));
  }

  async getSettings(): Promise<Settings> {
    const result = await this.db.from("settings").select("*").eq("id", 1).single();
    check("read settings", result.error);
    const row = settingsRow.parse(result.data);
    return {
      followupDays: row.followup_days,
      connectionNoteLimit: row.connection_note_limit,
      defaultTone: row.default_tone,
      timezone: row.timezone,
      followupsLastRun: row.followups_last_run,
    };
  }

  async updateSettings(patch: Partial<Settings>): Promise<void> {
    const columns: Record<keyof Settings, string> = {
      followupDays: "followup_days",
      connectionNoteLimit: "connection_note_limit",
      defaultTone: "default_tone",
      timezone: "timezone",
      followupsLastRun: "followups_last_run",
    };
    const row = Object.fromEntries(
      Object.entries(patch).map(([key, value]) => [columns[key as keyof Settings], value]),
    );
    check("save settings", (await this.db.from("settings").update(row).eq("id", 1)).error);
  }

  async recordAiCall(call: AiCall): Promise<void> {
    const { error } = await this.db.from("ai_calls").insert({
      job_id: call.jobId,
      stage: call.stage,
      model: call.model,
      input_tokens: call.inputTokens,
      output_tokens: call.outputTokens,
      cost_usd: call.costUsd,
    });
    check("record model call", error);
  }

  async costSince(since: Date): Promise<number> {
    const { data, error } = await this.db
      .from("ai_calls")
      .select("cost_usd")
      .gte("created_at", since.toISOString());
    check("sum cost", error);
    return z
      .array(z.object({ cost_usd: z.coerce.number() }))
      .parse(data)
      .reduce((sum, row) => sum + row.cost_usd, 0);
  }
}
