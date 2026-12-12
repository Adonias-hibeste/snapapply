// Plan limits on the web (M6 step 1). The database counts and refuses; this words the refusal
// and counts the AI calls the web server makes itself.
import "server-only";
import {
  blockMessage,
  parseUsage,
  planBlock,
  type PlanBlock,
  type Usage,
} from "@applyvue/core/plans";
import type { supabaseServer } from "@/lib/supabase/server";
import { SLOW_DOWN, withinUserLimit } from "@/lib/security/rate";

type UserDb = Awaited<ReturnType<typeof supabaseServer>>;

/** A refused request that the plan card can help with. */
export interface Blocked {
  ok: false;
  error: string;
  /** True for a plan limit (show the plans link), false for a short-term rate limit. */
  upgrade: boolean;
}

export async function loadUsage(db: UserDb, workspaceId: string): Promise<Usage | null> {
  const { data } = await db.rpc("my_usage", { p_workspace_id: workspaceId });
  return parseUsage(data);
}

async function blocked(db: UserDb, workspaceId: string, block: PlanBlock): Promise<Blocked> {
  const usage = await loadUsage(db, workspaceId);
  return { ok: false, error: blockMessage(block, usage?.plan ?? "free"), upgrade: true };
}

/** The Blocked answer for a database error that was a plan limit, else null. */
export async function blockedBy(
  db: UserDb,
  workspaceId: string,
  error: { code?: string; message?: string } | null,
): Promise<Blocked | null> {
  const block = planBlock(error);
  return block ? blocked(db, workspaceId, block) : null;
}

/** Counts one AI edit (quick edits, deal AI, comments, Explain); Blocked when used up. */
export async function countAiEdit(db: UserDb, workspaceId: string): Promise<Blocked | null> {
  if (!(await withinUserLimit(db, "user_ai")))
    return { ok: false, error: SLOW_DOWN, upgrade: false };
  const { data, error } = await db.rpc("use_quota", {
    p_workspace_id: workspaceId,
    p_metric: "ai_edit",
  });
  if (error) throw new Error("could not count the AI edit");
  return data ? null : blocked(db, workspaceId, "ai_edit");
}
