import "server-only";
import type { supabaseServer } from "../supabase/server";
import { listApplications, type AppSummary } from "./applications";

type Db = Awaited<ReturnType<typeof supabaseServer>>;

// Sent applications that are still waiting for an answer, soonest reminder first.
export async function listWaiting(db: Db): Promise<AppSummary[]> {
  const apps = await listApplications(db);
  return apps
    .filter((a) => (a.stage === "sent" || a.stage === "viewed") && a.nextFollowup)
    .sort((a, b) => (a.nextFollowup?.dueAt ?? "").localeCompare(b.nextFollowup?.dueAt ?? ""));
}
