"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { requireUser } from "../auth/session";
import { field } from "../form";
import { LOST_REASONS, STAGES, type Stage } from "../stages";

export type ActionResult = { ok: true } | { ok: false; error: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function refresh(id?: string) {
  revalidatePath("/app", "layout");
  if (id) revalidatePath(`/app/applications/${id}`);
}

export async function setStage(
  id: string,
  stage: Stage,
  lostReason?: string,
): Promise<ActionResult> {
  if (!UUID.test(id) || !STAGES.includes(stage))
    return { ok: false, error: "That change isn't valid." };
  if (stage === "lost" && !(lostReason && lostReason in LOST_REASONS)) {
    return { ok: false, error: "Say how it ended." };
  }
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("set_application_stage", {
    application_id: id,
    stage,
    ...(stage === "lost" && lostReason ? { lost_reason: lostReason } : {}),
  });
  if (error) {
    return {
      ok: false,
      error:
        error.code === "P0002"
          ? "This application no longer exists."
          : "Couldn't change the stage. Try again.",
    };
  }
  refresh(id);
  return { ok: true };
}

export async function snoozeFollowup(
  followupId: string,
  applicationId: string,
): Promise<ActionResult> {
  if (!UUID.test(followupId)) return { ok: false, error: "That reminder isn't valid." };
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("snooze_followup", { followup_id: followupId, days: 3 });
  if (error) return { ok: false, error: "Couldn't snooze it. Try again." };
  refresh(applicationId);
  return { ok: true };
}

export interface WorkspaceSettingsState {
  status: "idle" | "saved" | "error";
  message?: string;
  // What was submitted, so a rejected form keeps the user's input.
  values?: { followupDays: string; noteLimit: string; tone: string; reminderEmail: boolean };
}

export async function saveWorkspaceSettings(
  _prev: WorkspaceSettingsState,
  form: FormData,
): Promise<WorkspaceSettingsState> {
  const days = field(form, "followupDays")
    .split(/[\s,]+/)
    .filter(Boolean)
    .map(Number);
  const limit = Number(field(form, "noteLimit"));
  const tone = field(form, "tone").trim();
  const reminderEmail = form.get("reminderEmail") === "on";
  const values = {
    reminderEmail,
    followupDays: field(form, "followupDays"),
    noteLimit: field(form, "noteLimit"),
    tone,
  };
  if (
    days.length === 0 ||
    days.length > 5 ||
    days.some((d) => !Number.isInteger(d) || d < 1 || d > 60)
  ) {
    return {
      status: "error",
      message: "Follow-up days: up to five whole numbers from 1 to 60, like 2, 5, 10.",
      values,
    };
  }
  if (!Number.isInteger(limit) || limit < 100 || limit > 1000) {
    return { status: "error", message: "Note limit: a whole number from 100 to 1000.", values };
  }
  if (tone.length > 200)
    return { status: "error", message: "Keep the tone under 200 characters.", values };

  const { supabase, user } = await requireUser();
  const { data: member } = await supabase
    .from("members")
    .select("workspace_id")
    .eq("user_id", user.id)
    .limit(1)
    .maybeSingle();
  if (!member) return { status: "error", message: "No workspace found.", values };
  const sorted = [...new Set(days)].sort((a, b) => a - b);
  const { data, error } = await supabase
    .from("workspace_settings")
    .update({
      followup_days: sorted,
      connection_note_limit: limit,
      default_tone: tone,
      reminder_email: reminderEmail,
    })
    .eq("workspace_id", member.workspace_id)
    .select("workspace_id");
  // Row-level security turns a forbidden update into zero rows, not an error.
  if (error || data.length === 0) {
    return {
      status: "error",
      message: "Only the workspace owner or an admin can change these.",
      values,
    };
  }
  revalidatePath("/app/settings");
  return { status: "saved", values };
}

export type Theme = "system" | "light" | "dark";

export async function setTheme(theme: Theme): Promise<void> {
  const store = await cookies();
  if (theme === "system") store.delete("theme");
  else
    store.set("theme", theme, {
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
      sameSite: "lax",
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
    });
}
