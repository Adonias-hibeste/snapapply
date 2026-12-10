import type { Metadata } from "next";
import { MIN_VOICE_SAMPLES, parseVoiceProfile } from "@applyvue/core/voice";
import { requireWorkspace } from "@/lib/library/workspace";
import { Samples } from "./Samples";
import { VoiceEditor } from "./VoiceEditor";

export const metadata: Metadata = { title: "Voice" };

export default async function VoicePage() {
  const { supabase, workspaceId } = await requireWorkspace();
  const [{ data: samples }, { data: voice }] = await Promise.all([
    supabase
      .from("voice_samples")
      .select("id, channel, body, created_at")
      .order("created_at", { ascending: false }),
    supabase
      .from("voice_profiles")
      .select("profile, status, error, built_at, sample_count")
      .eq("workspace_id", workspaceId)
      .maybeSingle(),
  ]);
  const list = samples ?? [];

  return (
    <div className="flex max-w-5xl flex-col gap-8">
      <header>
        <h1 className="text-title font-semibold lg:text-display">Voice</h1>
        <p className="mt-1 max-w-xl text-body text-muted">
          Drafts should sound like you. Paste a few messages you wrote yourself; Applyvue learns
          your tone, openings and sign-offs, and you can change anything it learned.
        </p>
      </header>
      <div className="grid gap-8 lg:grid-cols-[1fr_1.1fr]">
        <Samples samples={list.map((s) => ({ id: s.id, channel: s.channel, body: s.body }))} />
        <VoiceEditor
          voice={voice?.built_at ? parseVoiceProfile(voice.profile) : null}
          status={(voice?.status ?? null) as "pending" | "building" | "done" | "failed" | null}
          error={voice?.error ?? null}
          builtFrom={voice?.sample_count ?? 0}
          canBuild={list.length >= MIN_VOICE_SAMPLES}
          needed={Math.max(0, MIN_VOICE_SAMPLES - list.length)}
        />
      </div>
    </div>
  );
}
