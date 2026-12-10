import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@applyvue/db/v1/database.types";
import { latencyByTask, type TaskLatency } from "@applyvue/core/latency";

/** The window the dashboard covers, and a cap so a busy month stays one quick query. */
export const LATENCY_DAYS = 30;
const MAX_RUNS = 5000;

/** AI speed per task for this workspace over the last 30 days. */
export async function getLatency(db: SupabaseClient<Database>): Promise<TaskLatency[]> {
  const since = new Date(Date.now() - LATENCY_DAYS * 86_400_000).toISOString();
  const { data, error } = await db
    .from("ai_runs")
    .select("task, first_token_ms, latency_ms, status, cost_micro_usd")
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(MAX_RUNS);
  if (error) throw new Error(`ai_runs: ${error.code}`);
  return latencyByTask(data);
}
