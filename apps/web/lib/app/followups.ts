"use server";

import { blockedBy } from "@/lib/plans";
import { revalidatePath } from "next/cache";
import { requireUser } from "../auth/session";
import type { ActionResult } from "./actions";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function refresh(applicationId: string) {
  revalidatePath("/app", "layout");
  revalidatePath(`/app/applications/${applicationId}`);
}

/** The database's reasons, in words. */
function problem(error: { code?: string; message?: string }, fallback: string): string {
  if (error.code === "P0002") return "That reminder is already done or gone.";
  if (error.code === "54000") return "Ten reminders is the most.";
  if (error.code === "22023") {
    if (error.message?.includes("order")) return "Keep reminders in date order.";
    if (error.message?.includes("waiting")) return "Only sent applications get reminders.";
    return "Pick a date in the next 120 days.";
  }
  return fallback;
}

function dueDate(iso: string): string | null {
  const t = Date.parse(iso);
  return Number.isNaN(t) ? null : new Date(t).toISOString();
}

export async function markFollowupSent(
  followupId: string,
  applicationId: string,
): Promise<ActionResult> {
  if (!UUID.test(followupId) || !UUID.test(applicationId))
    return { ok: false, error: "That reminder isn't valid." };
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("mark_followup_sent", { followup_id: followupId });
  if (error) return { ok: false, error: problem(error, "Couldn't mark it sent. Try again.") };
  refresh(applicationId);
  return { ok: true };
}

export async function moveFollowup(
  followupId: string,
  applicationId: string,
  dueIso: string,
): Promise<ActionResult> {
  const due = dueDate(dueIso);
  if (!UUID.test(followupId) || !UUID.test(applicationId) || !due)
    return { ok: false, error: "That date isn't valid." };
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("move_followup", { followup_id: followupId, due });
  if (error) return { ok: false, error: problem(error, "Couldn't move it. Try again.") };
  refresh(applicationId);
  return { ok: true };
}

export async function addFollowup(applicationId: string, dueIso: string): Promise<ActionResult> {
  const due = dueDate(dueIso);
  if (!UUID.test(applicationId) || !due) return { ok: false, error: "That date isn't valid." };
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("add_followup", { application_id: applicationId, due });
  if (error) return { ok: false, error: problem(error, "Couldn't add it. Try again.") };
  refresh(applicationId);
  return { ok: true };
}

export async function skipFollowup(
  followupId: string,
  applicationId: string,
): Promise<ActionResult> {
  if (!UUID.test(followupId) || !UUID.test(applicationId))
    return { ok: false, error: "That reminder isn't valid." };
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("skip_followup", { followup_id: followupId });
  if (error) return { ok: false, error: problem(error, "Couldn't skip it. Try again.") };
  refresh(applicationId);
  return { ok: true };
}

/** Asks the worker for a short follow-up on the message that was sent, on the same channel. */
export async function requestFollowupDraft(applicationId: string): Promise<ActionResult> {
  if (!UUID.test(applicationId)) return { ok: false, error: "This application no longer exists." };
  const { supabase } = await requireUser();
  const { data, error } = await supabase
    .from("applications")
    .update({
      draft_status: "pending",
      draft_error: null,
      draft_kind: "followup",
      // The worker uses the channel of the message being followed up.
      draft_channel: null,
      draft_instruction: null,
    })
    .eq("id", applicationId)
    .in("stage", ["sent", "viewed"])
    .or("draft_status.is.null,draft_status.in.(done,failed)")
    .select("id");
  if (error) {
    const { data: app } = await supabase
      .from("applications")
      .select("workspace_id")
      .eq("id", applicationId)
      .maybeSingle();
    const limit = app ? await blockedBy(supabase, app.workspace_id, error) : null;
    if (limit) return { ok: false, error: limit.error };
    return { ok: false, error: "Couldn't ask for a follow-up. Try again." };
  }
  if (!data.length)
    return { ok: false, error: "A draft is already being written, or this isn't sent yet." };
  refresh(applicationId);
  return { ok: true };
}
