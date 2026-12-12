"use server";

import { withinUserLimit } from "@/lib/security/rate";

import { revalidatePath } from "next/cache";
import { isSampleChannel } from "@applyvue/core/profile/style";
import { EMOJI_USE, voiceProfileSchema, type VoiceProfile } from "@applyvue/core/voice";
import { requireUser } from "../auth/session";
import { field } from "../form";
import { requireWorkspace } from "../library/workspace";

export type VoiceState = { status: "idle" | "saved" } | { status: "error"; message: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fail = (message: string): VoiceState => ({ status: "error", message });
const refresh = () => {
  revalidatePath("/app/voice");
};

export async function addSample(_prev: VoiceState, form: FormData): Promise<VoiceState> {
  // Browsers send form line breaks as \r\n.
  const body = field(form, "body").replace(/\r\n?/g, "\n").trim();
  const channel = field(form, "channel");
  if (body.length < 20) return fail("Paste a whole message you wrote, at least a few lines.");
  if (body.length > 20_000) return fail("That's too long. Paste up to 20,000 characters.");
  if (channel !== "general" && !isSampleChannel(channel)) return fail("Choose where you sent it.");
  const { supabase, workspaceId } = await requireWorkspace();
  const { error } = await supabase
    .from("voice_samples")
    .insert({ workspace_id: workspaceId, channel, body });
  if (error) return fail("Couldn't save that. Try again.");
  refresh();
  return { status: "saved" };
}

export async function deleteSample(id: string): Promise<void> {
  if (!UUID.test(id)) return;
  const { supabase } = await requireUser();
  await supabase.from("voice_samples").delete().eq("id", id);
  refresh();
}

/** Asks the worker to build the voice profile from the samples (replacing edits). */
export async function buildVoice(): Promise<void> {
  const { supabase, workspaceId } = await requireWorkspace();
  if (!(await withinUserLimit(supabase, "user_import"))) return;
  await supabase
    .from("voice_profiles")
    .upsert({ workspace_id: workspaceId, status: "pending", error: null });
  refresh();
}

const lines = (form: FormData, name: string, max: number) =>
  field(form, name)
    .split("\n")
    .map((l) => l.trim().slice(0, 120))
    .filter(Boolean)
    .slice(0, max);

export async function saveVoice(_prev: VoiceState, form: FormData): Promise<VoiceState> {
  const emoji = field(form, "emoji");
  const voice: VoiceProfile = voiceProfileSchema.parse({
    tone: field(form, "tone").trim().slice(0, 300),
    sentenceLength: field(form, "sentenceLength").trim().slice(0, 120),
    openings: lines(form, "openings", 8),
    signOffs: lines(form, "signOffs", 8),
    usePhrases: lines(form, "usePhrases", 15),
    avoidPhrases: lines(form, "avoidPhrases", 30),
    emoji: (EMOJI_USE as readonly string[]).includes(emoji) ? emoji : "never",
    rules: field(form, "rules")
      .split("\n")
      .map((l) => l.trim().slice(0, 300))
      .filter(Boolean)
      .slice(0, 20),
  });
  const { supabase, workspaceId } = await requireWorkspace();
  const { error } = await supabase
    .from("voice_profiles")
    .update({ profile: voice })
    .eq("workspace_id", workspaceId);
  if (error) return fail("Couldn't save your voice. Try again.");
  refresh();
  return { status: "saved" };
}
