import "server-only";
import {
  DraftContent,
  FitReasons,
  JobDetails,
  QualityChecks,
  parseRecord,
  type CheckState,
} from "@applyvue/core/records";
import type { supabaseServer } from "../supabase/server";
import { storedExtraction } from "@applyvue/core/capture";
import { channelLabel, STAGE_LABELS, type Stage } from "../stages";
import { docSchema, docToText, type Doc } from "@applyvue/core/documents";

// Every query here runs as the signed-in user, so row-level security limits it to their
// workspace. Nothing in this file filters by workspace itself.

type Db = Awaited<ReturnType<typeof supabaseServer>>;

export interface AppSummary {
  id: string;
  stage: Stage;
  lostReason: string | null;
  kind: "application" | "message";
  title: string;
  subtitle: string;
  contact: string | null;
  channel: string;
  versions: number;
  fitScore: number | null;
  preview: string | null;
  createdAt: string;
  sentAt: string | null;
  nextFollowup: { id: string; dueAt: string; sequence: number } | null;
}

const OPEN_FOLLOWUP = new Set(["scheduled", "snoozed", "prompted"]);

function title(
  kind: "application" | "message",
  job: { title: string | null; company: string | null },
  contact: string | null,
) {
  if (kind === "message") return contact ? `Message for ${contact}` : "Message";
  return job.title ?? job.company ?? "Untitled application";
}

const SUMMARY = `
  id, stage, lost_reason, sent_at, created_at,
  job:jobs!inner(title, company, extraction, fit_checks(score, created_at)),
  drafts(version, channel, content),
  followups(id, sequence, due_at, status)
` as const;

type SummaryRow = {
  id: string;
  stage: Stage;
  lost_reason: string | null;
  sent_at: string | null;
  created_at: string;
  job: {
    title: string | null;
    company: string | null;
    extraction: unknown;
    fit_checks: { score: number; created_at: string }[];
  };
  drafts: { version: number; channel: string; content: unknown }[];
  followups: { id: string; sequence: number; due_at: string; status: string }[];
};

function summarize(row: SummaryRow): AppSummary {
  const details = parseRecord(JobDetails, row.job.extraction);
  const latest = [...row.drafts].sort((a, b) => b.version - a.version)[0];
  const fit = [...row.job.fit_checks].sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  const next = row.followups
    .filter((f) => OPEN_FOLLOWUP.has(f.status))
    .sort((a, b) => a.due_at.localeCompare(b.due_at))[0];
  // Before the first draft, the channel is where the post says to apply.
  const channel = latest?.channel ?? storedExtraction(row.job.extraction)?.channel ?? "general";
  const content = latest ? parseRecord(DraftContent, latest.content) : null;
  return {
    id: row.id,
    stage: row.stage,
    lostReason: row.lost_reason,
    kind: details.kind,
    title: title(details.kind, row.job, details.contact),
    subtitle: [details.kind === "application" ? row.job.company : null, channelLabel(channel)]
      .filter(Boolean)
      .join(" · "),
    contact: details.contact,
    channel,
    versions: row.drafts.length,
    fitScore: fit?.score ?? null,
    preview: content?.body.slice(0, 280) ?? null,
    createdAt: row.created_at,
    sentAt: row.sent_at,
    nextFollowup: next ? { id: next.id, dueAt: next.due_at, sequence: next.sequence } : null,
  };
}

export async function listApplications(db: Db): Promise<AppSummary[]> {
  const { data, error } = await db
    .from("applications")
    .select(SUMMARY)
    .order("created_at", { ascending: false })
    .limit(500);
  if (error) throw new Error(`applications: ${error.code}`);
  return (data as unknown as SummaryRow[]).map(summarize);
}

export interface Version {
  number: number;
  kind: string;
  channel: string;
  content: DraftContent;
  quality: { name: string; state: CheckState }[];
  instruction: string | null;
  createdAt: string;
}

export interface Proposal {
  id: string;
  version: number;
  subject: string | null;
  content: Doc;
  draftVersion: number | null;
}

export interface HistoryEntry {
  id: string;
  version: number;
  source: "draft" | "autosave" | "restore" | "ai_edit";
  label: string | null;
  draftVersion: number | null;
  restoredFrom: number | null;
  createdAt: string;
  savedAt: string;
  subject: string | null;
  text: string;
}

/** History entries shown on the page; older ones stay in the database. */
const HISTORY_SHOWN = 30;

export interface AppDetail extends AppSummary {
  details: JobDetails & { deadline: string | null };
  jobId: string;
  fit: { score: number; verdict: string; reasons: string[]; redFlags: string[] } | null;
  fitStatus: "pending" | "scoring" | "done" | "failed" | null;
  fitError: string | null;
  draftStatus: "pending" | "drafting" | "done" | "failed" | null;
  draftError: string | null;
  drafts: Version[];
  proposal: Proposal | null;
  history: HistoryEntry[];
  /** Every reminder, in order, with its state; the open ones can be moved, skipped or marked sent. */
  followups: { id: string; sequence: number; dueAt: string; status: string }[];
  draftKind: "application" | "followup" | null;
  timeline: {
    at: string;
    kind: "created" | "draft" | "stage" | "followup" | "email" | "proof";
    label: string;
  }[];
}

export async function getApplication(db: Db, id: string): Promise<AppDetail | null> {
  const { data, error } = await db
    .from("applications")
    .select(
      `id, stage, lost_reason, sent_at, created_at, draft_status, draft_error, draft_kind,
       job:jobs!inner(id, title, company, extraction, deadline, fit_status, fit_error,
         fit_checks(score, verdict, reasons, red_flags, created_at)),
       drafts(version, kind, channel, content, quality, instruction, created_at),
       followups(id, sequence, due_at, status),
       stage_events(from_stage, to_stage, at, source),
       email_sends(status, to_email, finished_at),
       share_links(kind, created_at, views(first_at, visits)),
       documents(id, version, subject, content, draft_version,
         document_versions(id, version, source, label, draft_version, restored_from, created_at, saved_at,
           subject, content))`,
    )
    .eq("id", id)
    // Deal pack documents (budget, timeline) belong to the deal pack page, not here.
    .eq("documents.kind", "proposal")
    .maybeSingle();
  if (error) throw new Error(`application: ${error.code}`);
  if (!data) return null;
  const row = data as unknown as SummaryRow & {
    draft_status: AppDetail["draftStatus"];
    draft_error: string | null;
    draft_kind: "application" | "followup" | null;
    job: SummaryRow["job"] & {
      id: string;
      deadline: string | null;
      fit_status: AppDetail["fitStatus"];
      fit_error: string | null;
      fit_checks: {
        score: number;
        verdict: string;
        reasons: unknown;
        red_flags: unknown;
        created_at: string;
      }[];
    };
    drafts: {
      version: number;
      kind: string;
      channel: string;
      content: unknown;
      quality: unknown;
      instruction: string | null;
      created_at: string;
    }[];
    stage_events: { from_stage: Stage | null; to_stage: Stage; at: string; source: string }[];
    email_sends: { status: string; to_email: string; finished_at: string | null }[];
    share_links: {
      kind: string;
      created_at: string;
      views: { first_at: string; visits: number }[];
    }[];
    documents: {
      id: string;
      version: number;
      subject: string | null;
      content: unknown;
      draft_version: number | null;
      document_versions: {
        id: string;
        version: number;
        source: HistoryEntry["source"];
        label: string | null;
        draft_version: number | null;
        restored_from: number | null;
        created_at: string;
        saved_at: string;
        subject: string | null;
        content: unknown;
      }[];
    }[];
  };
  const summary = summarize(row);
  const docRow = row.documents[0];
  const content = docRow ? docSchema.safeParse(docRow.content) : null;
  const proposal: Proposal | null =
    docRow && content?.success
      ? {
          id: docRow.id,
          version: docRow.version,
          subject: docRow.subject,
          content: content.data,
          draftVersion: docRow.draft_version,
        }
      : null;
  const history: HistoryEntry[] = [...(docRow?.document_versions ?? [])]
    .sort((a, b) => b.version - a.version)
    .slice(0, HISTORY_SHOWN)
    .map((v) => {
      const doc = docSchema.safeParse(v.content);
      return {
        id: v.id,
        version: v.version,
        source: v.source,
        label: v.label,
        draftVersion: v.draft_version,
        restoredFrom: v.restored_from,
        createdAt: v.created_at,
        savedAt: v.saved_at,
        subject: v.subject,
        text: doc.success ? docToText(doc.data) : "",
      };
    });
  const fit = [...row.job.fit_checks].sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  const versions = [...row.drafts]
    .sort((a, b) => a.version - b.version)
    .map((d) => ({
      number: d.version,
      kind: d.kind,
      channel: d.channel,
      content: parseRecord(DraftContent, d.content),
      quality: parseRecord(QualityChecks, d.quality),
      instruction: d.instruction,
      createdAt: d.created_at,
    }));

  const timeline: AppDetail["timeline"] = [
    { at: row.created_at, kind: "created" as const, label: "Created" },
    ...versions.slice(1).map((v) => ({
      at: v.createdAt,
      kind: "draft" as const,
      label: `Version ${String(v.number)}`,
    })),
    ...row.stage_events.map((e) => ({
      at: e.at,
      kind: "stage" as const,
      label:
        e.source === "client"
          ? `${STAGE_LABELS[e.to_stage]} by the client`
          : `Moved to ${STAGE_LABELS[e.to_stage]}`,
    })),
    ...row.email_sends
      .filter((m) => m.status === "sent" && m.finished_at)
      .map((m) => ({
        at: m.finished_at ?? "",
        kind: "email" as const,
        label: `Emailed to ${m.to_email}`,
      })),
    ...row.share_links.flatMap((l) => [
      { at: l.created_at, kind: "proof" as const, label: "Proof page link made" },
      // One entry per visitor's first look; later visits are counted on the proof card.
      ...l.views.map((v) => ({
        at: v.first_at,
        kind: "proof" as const,
        label:
          v.visits > 1 ? `Proof page opened (${String(v.visits)} visits)` : "Proof page opened",
      })),
    ]),
    ...row.followups
      .filter((f) => f.status === "sent")
      .map((f) => ({
        at: f.due_at,
        kind: "followup" as const,
        label: `Follow-up ${String(f.sequence)} sent`,
      })),
    ...row.followups
      .filter((f) => OPEN_FOLLOWUP.has(f.status))
      .map((f) => ({
        at: f.due_at,
        kind: "followup" as const,
        label: `Follow-up ${String(f.sequence)}`,
      })),
  ].sort((a, b) => a.at.localeCompare(b.at));

  return {
    ...summary,
    details: { ...parseRecord(JobDetails, row.job.extraction), deadline: row.job.deadline },
    jobId: row.job.id,
    fit: fit
      ? {
          score: fit.score,
          verdict: fit.verdict,
          reasons: parseRecord(FitReasons, fit.reasons),
          redFlags: parseRecord(FitReasons, fit.red_flags),
        }
      : null,
    fitStatus: row.job.fit_status,
    fitError: row.job.fit_error,
    draftStatus: row.draft_status,
    draftError: row.draft_error,
    draftKind: row.draft_kind,
    followups: [...row.followups]
      .sort((a, b) => a.sequence - b.sequence)
      .map((f) => ({ id: f.id, sequence: f.sequence, dueAt: f.due_at, status: f.status })),
    drafts: versions,
    proposal,
    history,
    timeline,
  };
}
