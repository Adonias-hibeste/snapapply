import "server-only";
import { OpenRouterProvider } from "@applyvue/ai/openrouter";
import type { StreamingProvider } from "@applyvue/ai/provider";
import { StandInEditor } from "@applyvue/ai/edit/standIn";
import { DEFAULT_BANNED } from "@applyvue/core/profile/defaultBanned";
import { parseVoiceProfile } from "@applyvue/core/voice";
import { env } from "../env";
import { supabaseAdmin } from "../supabase/admin";
import type { supabaseServer } from "../supabase/server";

type UserDb = Awaited<ReturnType<typeof supabaseServer>>;

/** Quick edits a workspace may run per hour: plenty for real editing, a cap on runaway costs. */
export const QUICK_EDITS_PER_HOUR = 120;

/** The model for quick edits; the free stand-in outside production and in the demo. */
export function editProvider(demo = false): { provider: StreamingProvider; model: string } {
  if (!env.aiLive() || demo) return { provider: new StandInEditor(), model: "stand-in" };
  return {
    provider: new OpenRouterProvider({ apiKey: env.openRouterKey(), timeoutMs: 30_000 }),
    model: env.quickModel(),
  };
}

/** The built-in phrases to avoid plus the user's own, once their voice profile is built. */
export async function bannedPhrases(db: UserDb, workspaceId: string): Promise<string[]> {
  const { data } = await db
    .from("voice_profiles")
    .select("profile, built_at")
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  const voice = data?.built_at ? parseVoiceProfile(data.profile) : null;
  return [...new Set([...DEFAULT_BANNED, ...(voice?.avoidPhrases ?? [])])];
}

export async function quickEditsLastHour(db: UserDb, workspaceId: string): Promise<number> {
  const { count } = await db
    .from("ai_runs")
    .select("id", { count: "exact", head: true })
    .eq("workspace_id", workspaceId)
    .eq("task", "quick_edit")
    .gte("created_at", new Date(Date.now() - 3_600_000).toISOString());
  return count ?? 0;
}

export interface RunRecord {
  workspaceId: string;
  model: string;
  status: "ok" | "error" | "cancelled";
  errorKind?: string | undefined;
  inputTokens?: number;
  outputTokens?: number;
  costUsd?: number;
  firstTokenMs: number | null;
  latencyMs: number;
}

/** One ai_runs row per quick edit, including stopped and failed ones, for the latency numbers. */
export const recordQuickEdit = (run: RunRecord): Promise<void> => recordAiRun("quick_edit", run);

/** One ai_runs row per AI call: the task, model, tokens, cost and how long it took. */
export async function recordAiRun(task: string, run: RunRecord): Promise<void> {
  await supabaseAdmin()
    .from("ai_runs")
    .insert({
      workspace_id: run.workspaceId,
      task,
      model: run.model,
      status: run.status,
      error_kind: run.errorKind ?? null,
      input_tokens: run.inputTokens ?? 0,
      output_tokens: run.outputTokens ?? 0,
      cost_micro_usd: Math.round((run.costUsd ?? 0) * 1_000_000),
      first_token_ms: run.firstTokenMs,
      latency_ms: run.latencyMs,
    });
}
