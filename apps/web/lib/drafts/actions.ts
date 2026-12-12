"use server";

import { revalidatePath } from "next/cache";
import { CHANNELS, type Channel } from "@applyvue/core/pipeline/schema";
import { requireUser } from "../auth/session";
import { blockedBy, type Blocked } from "../plans";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isChannel = (c: string): c is Channel => (CHANNELS as readonly string[]).includes(c);

export type DraftRequest = { ok: true } | { ok: false; error: string } | Blocked;

/** Asks the worker for a new draft version, on a channel and with an optional instruction. */
export async function requestDraft(
  applicationId: string,
  channel: string,
  instruction: string,
): Promise<DraftRequest> {
  if (!UUID.test(applicationId)) return { ok: false, error: "This application no longer exists." };
  if (!isChannel(channel)) return { ok: false, error: "Choose where you'll send it." };
  const note = instruction.replace(/\s+/g, " ").trim();
  if (note.length > 500) return { ok: false, error: "Keep the instruction under 500 characters." };
  const { supabase } = await requireUser();
  const { data, error } = await supabase
    .from("applications")
    .update({
      draft_status: "pending",
      draft_error: null,
      draft_channel: channel,
      draft_instruction: note || null,
      draft_kind: null,
    })
    .eq("id", applicationId)
    // Not while one is already being written.
    .or("draft_status.is.null,draft_status.in.(done,failed)")
    .select("id");
  if (error) {
    const { data: app } = await supabase
      .from("applications")
      .select("workspace_id")
      .eq("id", applicationId)
      .maybeSingle();
    const limit = app ? await blockedBy(supabase, app.workspace_id, error) : null;
    return limit ?? { ok: false, error: "Couldn't ask for a draft. Try again." };
  }
  if (!data.length) return { ok: false, error: "A draft is already being written." };
  revalidatePath(`/app/applications/${applicationId}`);
  return { ok: true };
}
