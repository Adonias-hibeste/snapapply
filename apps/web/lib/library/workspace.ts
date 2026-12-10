import "server-only";
import { requireUser } from "../auth/session";

/** The signed-in user and their workspace. Row-level security checks every query again. */
export async function requireWorkspace() {
  const { supabase, user } = await requireUser();
  const { data, error } = await supabase
    .from("members")
    .select("workspace_id")
    .eq("user_id", user.id)
    .order("created_at")
    .limit(1)
    .single();
  if (error) throw new Error("No workspace for this account.");
  return { supabase, user, workspaceId: data.workspace_id };
}
