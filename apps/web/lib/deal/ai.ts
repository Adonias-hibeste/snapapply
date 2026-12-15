"use server";

// AI on the deal pack (M5 step 5). The browser sends what it shows now (it may be ahead of the
// last autosave); the answer is a list of operations only. The browser previews them with the
// same core code and applies the ones the user accepts, so nothing changes without review.
import { countAiEdit } from "@/lib/plans";
import { OpenRouterProvider } from "@applyvue/ai/openrouter";
import { AiError, type AiProvider } from "@applyvue/ai/provider";
import {
  DEAL_TASKS,
  dealEditInput,
  dealPackEdit,
  draftDealPack,
  suggestClauses,
  type DealTask,
} from "@applyvue/ai/deal/dealAi";
import {
  COMMENT_TASKS,
  applyClientComment,
  summarizeClientComments,
  type ClientCommentIn,
  type CommentSummary,
} from "@applyvue/ai/deal/comments";
import { explainClause, type Explanation } from "@applyvue/ai/deal/explain";
import { StandInDealAi } from "@applyvue/ai/deal/standIn";
import { newBlockId } from "@applyvue/core/documents";
import { dealSchema } from "@applyvue/core/deal/deal";
import { CLAUSE_KEYS, dealDocSchema, type ClauseKey } from "@applyvue/core/deal/document";
import { DEAL_DOC_KINDS, type DealOp, type DealState } from "@applyvue/core/deal/ops";
import { bannedPhrases, recordAiRun } from "../ai/quickEdit";
import { requireUser } from "../auth/session";
import { isDemoUser } from "../demo/guard";
import { env } from "../env";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_JSON = 600_000;
/** Deal AI calls a workspace may make per hour: plenty for real use, a cap on runaway costs. */
const DEAL_AI_PER_HOUR = 60;
/** Every deal AI task shares that limit. */
const LIMITED = [...DEAL_TASKS, "deal_explain", ...COMMENT_TASKS];

export type DealAiAnswer =
  { ok: true; ops: DealOp[]; note: string; model: string } | { ok: false; error: string };

function provider(demo: boolean): { provider: AiProvider; model: string } {
  if (!env.aiLive() || demo) return { provider: new StandInDealAi(), model: "stand-in" };
  return {
    provider: new OpenRouterProvider({ apiKey: env.openRouterKey(), timeoutMs: 30_000 }),
    model: env.quickModel(),
  };
}

/** The deal and documents as the browser has them, checked like a save. */
function parseState(json: string): DealState | null {
  if (json.length > MAX_JSON) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return null;
  }
  const r = raw as { deal?: unknown; docs?: Record<string, unknown> } | null;
  const deal = dealSchema.safeParse(r?.deal);
  if (!deal.success) return null;
  const docs: DealState["docs"] = {};
  for (const kind of DEAL_DOC_KINDS) {
    if (r?.docs?.[kind] === undefined) continue;
    const doc = dealDocSchema.safeParse(r.docs[kind]);
    if (!doc.success) return null;
    docs[kind] = doc.data;
  }
  return { deal: deal.data, docs };
}

interface JobRow {
  title: string | null;
  company: string | null;
  deliverables: string[];
  skills: string[];
  extraction: unknown;
}

/** The job post's own words if we have them, else what was read from it. */
function jobText(job: JobRow): string {
  const ex = job.extraction as { message_text?: unknown; requirements?: unknown } | null;
  if (typeof ex?.message_text === "string" && ex.message_text.trim()) {
    return ex.message_text.slice(0, 8000);
  }
  const requirements = Array.isArray(ex?.requirements) ? ex.requirements.map(String) : [];
  return [
    job.title && `Title: ${job.title}`,
    job.company && `Company: ${job.company}`,
    ...job.deliverables.map((d) => `- ${d}`),
    ...requirements.map((r) => `- ${r}`),
    job.skills.length > 0 && `Skills: ${job.skills.join(", ")}`,
  ]
    .filter(Boolean)
    .join("\n");
}

export async function askDealAi(
  applicationId: string,
  task: DealTask,
  instruction: string,
  stateJson: string,
): Promise<DealAiAnswer> {
  if (!UUID.test(applicationId) || !DEAL_TASKS.includes(task)) {
    return { ok: false, error: "This deal pack no longer exists." };
  }
  const ask = task === "deal_edit" ? dealEditInput.safeParse({ instruction }) : null;
  if (ask && !ask.success)
    return { ok: false, error: "Say what to change, in up to 500 characters." };
  const state = parseState(stateJson);
  if (!state) return { ok: false, error: "Couldn't read the deal. Reload and try again." };

  const { supabase, user } = await requireUser();
  const { data: app } = await supabase
    .from("applications")
    .select("workspace_id, job:jobs!inner(title, company, deliverables, skills, extraction)")
    .eq("id", applicationId)
    .maybeSingle();
  if (!app) return { ok: false, error: "This deal pack no longer exists." };
  const workspaceId = app.workspace_id;

  const { count } = await supabase
    .from("ai_runs")
    .select("id", { count: "exact", head: true })
    .eq("workspace_id", workspaceId)
    .in("task", LIMITED)
    .gte("created_at", new Date(Date.now() - 3_600_000).toISOString());
  if ((count ?? 0) >= DEAL_AI_PER_HOUR) {
    return {
      ok: false,
      error: "That's a lot of AI changes this hour. Try again in a few minutes.",
    };
  }
  if (task === "deal_clauses" && !state.docs.contract) {
    return { ok: false, error: "Start the contract first." };
  }

  const banned = await bannedPhrases(supabase, workspaceId);
  const limit = await countAiEdit(supabase, workspaceId);
  if (limit) return limit;
  const { provider: p, model } = provider(isDemoUser(user));
  const deps = { provider: p, model, banned };
  const started = Date.now();
  try {
    let r;
    if (task === "deal_edit") {
      r = await dealPackEdit(deps, state, instruction);
    } else if (task === "deal_clauses") {
      r = await suggestClauses(deps, state, jobText(app.job));
    } else {
      const { data: profile } = await supabase
        .from("profiles")
        .select("hourly_rate_minor")
        .eq("user_id", user.id)
        .maybeSingle();
      const rate = profile?.hourly_rate_minor == null ? null : BigInt(profile.hourly_rate_minor);
      r = await draftDealPack(deps, state, jobText(app.job), rate, newBlockId);
    }
    await recordAiRun(task, {
      workspaceId,
      model: r.model,
      status: "ok",
      inputTokens: r.usage.inputTokens,
      outputTokens: r.usage.outputTokens,
      costUsd: r.usage.costUsd,
      firstTokenMs: null,
      latencyMs: r.latencyMs,
    });
    return { ok: true, ops: r.ops, note: r.note, model: r.model };
  } catch (e) {
    const kind = e instanceof AiError ? e.kind : "unknown";
    // The kind only: never the deal or the instruction.
    console.warn("deal ai failed", task, kind);
    await recordAiRun(task, {
      workspaceId,
      model,
      status: "error",
      errorKind: kind,
      firstTokenMs: null,
      latencyMs: Date.now() - started,
    });
    return { ok: false, error: "The AI couldn't answer this time. Try again." };
  }
}

export type ExplainAnswer = ({ ok: true } & Explanation) | { ok: false; error: string };

/** Explains one clause of the contract as the browser shows it now. Changes nothing. */
export async function explainDealClause(
  applicationId: string,
  key: string,
  stateJson: string,
): Promise<ExplainAnswer> {
  const clause = CLAUSE_KEYS.find((k): k is ClauseKey => k === key);
  if (!UUID.test(applicationId) || !clause)
    return { ok: false, error: "That clause no longer exists." };
  const state = parseState(stateJson);
  if (!state?.docs.contract)
    return { ok: false, error: "Couldn't read the contract. Reload and try again." };

  const { supabase, user } = await requireUser();
  const { data: app } = await supabase
    .from("applications")
    .select("workspace_id")
    .eq("id", applicationId)
    .maybeSingle();
  if (!app) return { ok: false, error: "This deal pack no longer exists." };
  const workspaceId = app.workspace_id;
  const { count } = await supabase
    .from("ai_runs")
    .select("id", { count: "exact", head: true })
    .eq("workspace_id", workspaceId)
    .in("task", LIMITED)
    .gte("created_at", new Date(Date.now() - 3_600_000).toISOString());
  if ((count ?? 0) >= DEAL_AI_PER_HOUR) {
    return { ok: false, error: "That's a lot of AI help this hour. Try again in a few minutes." };
  }

  const banned = await bannedPhrases(supabase, workspaceId);
  const limit = await countAiEdit(supabase, workspaceId);
  if (limit) return limit;
  const { provider: p, model } = provider(isDemoUser(user));
  const started = Date.now();
  try {
    const r = await explainClause(
      { provider: p, model, banned },
      state.deal,
      state.docs.contract,
      clause,
    );
    await recordAiRun("deal_explain", {
      workspaceId,
      model: r.model,
      status: "ok",
      inputTokens: r.usage.inputTokens,
      outputTokens: r.usage.outputTokens,
      costUsd: r.usage.costUsd,
      firstTokenMs: null,
      latencyMs: r.latencyMs,
    });
    return {
      ok: true,
      summary: r.summary,
      forYou: r.forYou,
      watchOut: r.watchOut,
      changes: r.changes,
    };
  } catch (e) {
    const kind = e instanceof AiError ? e.kind : "unknown";
    console.warn("deal explain failed", kind);
    await recordAiRun("deal_explain", {
      workspaceId,
      model,
      status: "error",
      errorKind: kind,
      firstTokenMs: null,
      latencyMs: Date.now() - started,
    });
    return { ok: false, error: "Couldn't explain it this time. Try again." };
  }
}

type UserDb = Awaited<ReturnType<typeof requireUser>>["supabase"];

/** The application's workspace if the user may see it and it is under the hourly limit. */
async function allowed(
  supabase: UserDb,
  applicationId: string,
): Promise<{ workspaceId: string } | { error: string }> {
  const { data: app } = await supabase
    .from("applications")
    .select("workspace_id")
    .eq("id", applicationId)
    .maybeSingle();
  if (!app) return { error: "This deal pack no longer exists." };
  const { count } = await supabase
    .from("ai_runs")
    .select("id", { count: "exact", head: true })
    .eq("workspace_id", app.workspace_id)
    .in("task", LIMITED)
    .gte("created_at", new Date(Date.now() - 3_600_000).toISOString());
  if ((count ?? 0) >= DEAL_AI_PER_HOUR) {
    return { error: "That's a lot of AI help this hour. Try again in a few minutes." };
  }
  return { workspaceId: app.workspace_id };
}

const DOC_KINDS = ["budget", "timeline", "contract"] as const;
const asComment = (c: {
  id: string;
  author_name: string;
  doc_kind: string | null;
  body: string;
}): ClientCommentIn => ({
  id: c.id,
  author: c.author_name,
  doc: DOC_KINDS.find((k) => k === c.doc_kind) ?? null,
  body: c.body,
});

/**
 * Changes that would meet one client comment, as operations for the review. The comment is read
 * from the database (row-level security keeps it to the user's workspace), never from the browser.
 */
export async function applyCommentWithAi(
  applicationId: string,
  commentId: string,
  stateJson: string,
): Promise<DealAiAnswer> {
  if (!UUID.test(applicationId) || !UUID.test(commentId)) {
    return { ok: false, error: "That comment no longer exists." };
  }
  const state = parseState(stateJson);
  if (!state) return { ok: false, error: "Couldn't read the deal. Reload and try again." };
  const { supabase, user } = await requireUser();
  const gate = await allowed(supabase, applicationId);
  if ("error" in gate) return { ok: false, error: gate.error };
  const { data: comment } = await supabase
    .from("deal_comments")
    .select("id, author_name, doc_kind, body, deal_sends!inner(application_id)")
    .eq("id", commentId)
    .eq("deal_sends.application_id", applicationId)
    .maybeSingle();
  if (!comment) return { ok: false, error: "That comment no longer exists." };

  const banned = await bannedPhrases(supabase, gate.workspaceId);
  const limit = await countAiEdit(supabase, gate.workspaceId);
  if (limit) return limit;
  const { provider: p, model } = provider(isDemoUser(user));
  const started = Date.now();
  try {
    const r = await applyClientComment({ provider: p, model, banned }, state, asComment(comment));
    await recordAiRun("deal_comment", {
      workspaceId: gate.workspaceId,
      model: r.model,
      status: "ok",
      inputTokens: r.usage.inputTokens,
      outputTokens: r.usage.outputTokens,
      costUsd: r.usage.costUsd,
      firstTokenMs: null,
      latencyMs: r.latencyMs,
    });
    return { ok: true, ops: r.ops, note: r.note, model: r.model };
  } catch (e) {
    const kind = e instanceof AiError ? e.kind : "unknown";
    console.warn("deal comment ai failed", kind);
    await recordAiRun("deal_comment", {
      workspaceId: gate.workspaceId,
      model,
      status: "error",
      errorKind: kind,
      firstTokenMs: null,
      latencyMs: Date.now() - started,
    });
    return { ok: false, error: "The AI couldn't answer this time. Try again." };
  }
}

export type SummaryAnswer =
  ({ ok: true } & Pick<CommentSummary, "overview" | "points">) | { ok: false; error: string };

/** The open comments on the live client link, grouped into what the client wants. */
export async function summarizeComments(applicationId: string): Promise<SummaryAnswer> {
  if (!UUID.test(applicationId)) return { ok: false, error: "This deal pack no longer exists." };
  const { supabase, user } = await requireUser();
  const gate = await allowed(supabase, applicationId);
  if ("error" in gate) return { ok: false, error: gate.error };
  const { data: link } = await supabase
    .from("share_links")
    .select("id")
    .eq("application_id", applicationId)
    .eq("kind", "deal")
    .is("revoked_at", null)
    .maybeSingle();
  const { data: rows } = link
    ? await supabase
        .from("deal_comments")
        .select("id, author_name, doc_kind, body, created_at, deal_sends!inner(share_link_id)")
        .eq("deal_sends.share_link_id", link.id)
        .is("resolved_at", null)
        .order("created_at")
        .limit(60)
    : { data: [] };
  if (!rows?.length) return { ok: false, error: "There are no open comments to summarise." };

  const banned = await bannedPhrases(supabase, gate.workspaceId);
  const limit = await countAiEdit(supabase, gate.workspaceId);
  if (limit) return limit;
  const { provider: p, model } = provider(isDemoUser(user));
  const started = Date.now();
  try {
    const r = await summarizeClientComments({ provider: p, model, banned }, rows.map(asComment));
    await recordAiRun("deal_comment_summary", {
      workspaceId: gate.workspaceId,
      model: r.model,
      status: "ok",
      inputTokens: r.usage.inputTokens,
      outputTokens: r.usage.outputTokens,
      costUsd: r.usage.costUsd,
      firstTokenMs: null,
      latencyMs: r.latencyMs,
    });
    return { ok: true, overview: r.overview, points: r.points };
  } catch (e) {
    const kind = e instanceof AiError ? e.kind : "unknown";
    console.warn("deal comment summary failed", kind);
    await recordAiRun("deal_comment_summary", {
      workspaceId: gate.workspaceId,
      model,
      status: "error",
      errorKind: kind,
      firstTokenMs: null,
      latencyMs: Date.now() - started,
    });
    return { ok: false, error: "Couldn't summarise them this time. Try again." };
  }
}
