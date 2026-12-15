"use server";

import { revalidatePath } from "next/cache";
import { saveBrandKit } from "../brand/save";
import { field } from "../form";
import { requireWorkspace } from "../library/workspace";
import { CURRENCIES, validTimezone } from "../onboarding/options";
import { DEMO_REFUSAL } from "@/lib/demo/guard";
import { demoSession } from "@/lib/demo/session";

// Settings that were only reachable during onboarding (M6 step 3).
export type SettingsState = { status: "idle" | "saved" } | { status: "error"; message: string };
const fail = (message: string): SettingsState => ({ status: "error", message });

/** Name, headline, rate, currency and time zone. Name and headline stay Ready facts for drafts. */
export async function saveProfile(_prev: SettingsState, form: FormData): Promise<SettingsState> {
  const name = field(form, "name").trim().slice(0, 80);
  const headline = field(form, "headline").trim().slice(0, 160);
  const rateText = field(form, "rate").trim();
  const currency = field(form, "currency");
  const timezone = field(form, "timezone");
  if (!name) return fail("Add your name.");
  if (!headline) return fail("Say what you do in a few words.");
  const rate = rateText ? Number(rateText) : null;
  if (rate !== null && (!Number.isFinite(rate) || rate < 0 || rate > 100_000)) {
    return fail("Use a number for your rate.");
  }
  if (!CURRENCIES.includes(currency)) return fail("Choose a currency.");
  if (!validTimezone(timezone)) return fail("Choose a time zone.");

  const { supabase, user, workspaceId } = await requireWorkspace();
  const { error } = await supabase
    .from("profiles")
    .update({
      display_name: name,
      headline,
      currency,
      // Money is stored in minor units (cents).
      hourly_rate_minor: rate === null ? null : Math.round(rate * 100),
      timezone,
    })
    .eq("user_id", user.id)
    .eq("workspace_id", workspaceId);
  if (error) return fail("Couldn't save that. Try again.");
  // Drafts read the library, so the name and title there follow what the user typed.
  const { error: factError } = await supabase.from("profile_facts").upsert(
    [
      { key: "identity.name", label: "Name", value: name, position: 0 },
      { key: "identity.title", label: "Title", value: headline, position: 1 },
    ].map((f) => ({
      workspace_id: workspaceId,
      section: "identity",
      grouping: "",
      status: "ready" as const,
      ...f,
    })),
    { onConflict: "workspace_id,key" },
  );
  if (factError) return fail("Saved, but the library didn't update. Try again.");
  revalidatePath("/app/settings");
  revalidatePath("/app/library");
  return { status: "saved" };
}

/** Colour, font and logo for proof pages and deal documents. */
export async function saveBrandSettings(
  _prev: SettingsState,
  form: FormData,
): Promise<SettingsState> {
  const problem = await saveBrandKit(form);
  if (problem) return fail(problem);
  revalidatePath("/app/settings");
  return { status: "saved" };
}

/** Follow-up reminder emails on or off. */
export async function setReminderEmail(on: boolean): Promise<SettingsState> {
  if (await demoSession()) return fail(DEMO_REFUSAL);
  if (typeof on !== "boolean") return fail("That didn't work. Try again.");
  const { supabase, workspaceId } = await requireWorkspace();
  const { data, error } = await supabase
    .from("workspace_settings")
    .update({ reminder_email: on })
    .eq("workspace_id", workspaceId)
    .select("workspace_id");
  if (error || data.length === 0) return fail("That didn't work. Try again.");
  revalidatePath("/app/settings");
  return { status: "saved" };
}
