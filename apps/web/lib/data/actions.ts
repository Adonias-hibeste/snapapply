"use server";

import { revalidatePath } from "next/cache";
import { requireWorkspace } from "../library/workspace";
import { DEMO_REFUSAL } from "@/lib/demo/guard";
import { demoSession } from "@/lib/demo/session";

/** Asks the worker for an archive of everything in the workspace (M6 step 4). */
export async function requestExport(): Promise<{ ok: true } | { ok: false; error: string }> {
  if (await demoSession()) return { ok: false, error: DEMO_REFUSAL };
  const { supabase, workspaceId } = await requireWorkspace();
  const { error } = await supabase.rpc("request_data_export", { p_workspace_id: workspaceId });
  if (error) {
    if (error.code === "54000") {
      return { ok: false, error: "That's three exports today. Try again tomorrow." };
    }
    return { ok: false, error: "Couldn't start the export. Try again." };
  }
  revalidatePath("/app/settings");
  return { ok: true };
}
