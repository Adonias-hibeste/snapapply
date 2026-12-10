"use client";

import { startTransition, useActionState, useEffect, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, Wand2 } from "lucide-react";
import type { VoiceProfile } from "@applyvue/core/voice";
import { Button } from "@applyvue/ui/Button";
import { Card } from "@applyvue/ui/Card";
import { useToast } from "@applyvue/ui/toast";
import { buildVoice, saveVoice, type VoiceState } from "@/lib/voice/actions";

const input =
  "w-full rounded-card border border-border bg-surface px-3 text-body outline-none transition-colors placeholder:text-muted focus:border-accent";
const POLL_MS = 2000;

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-small font-medium">
        {label} {hint && <span className="font-normal text-muted">{hint}</span>}
      </span>
      {children}
    </label>
  );
}

export function VoiceEditor({
  voice,
  status,
  error,
  builtFrom,
  canBuild,
  needed,
}: {
  voice: VoiceProfile | null;
  status: "pending" | "building" | "done" | "failed" | null;
  error: string | null;
  builtFrom: number;
  canBuild: boolean;
  needed: number;
}) {
  const router = useRouter();
  const toast = useToast();
  const [building, startBuild] = useTransition();
  const [state, run, saving] = useActionState<VoiceState, FormData>(saveVoice, { status: "idle" });
  const working = status === "pending" || status === "building";

  useEffect(() => {
    if (state.status === "saved") toast("Voice saved. New drafts use it.");
  }, [state, toast]);

  // While the worker builds, the page checks again every two seconds.
  useEffect(() => {
    if (!working) return;
    const timer = setInterval(() => {
      router.refresh();
    }, POLL_MS);
    return () => {
      clearInterval(timer);
    };
  }, [working, router]);

  const build = (
    <Button
      variant={voice ? "ghost" : "primary"}
      icon={Wand2}
      disabled={!canBuild || building || working}
      onClick={() => {
        if (
          voice &&
          !window.confirm("Learn your voice again from the samples? This replaces your edits.")
        ) {
          return;
        }
        startBuild(async () => {
          await buildVoice();
          router.refresh();
        });
      }}
    >
      {voice ? "Learn again" : "Learn my voice"}
    </Button>
  );

  return (
    <Card title="Your voice">
      <div className="flex flex-col gap-4">
        {working ? (
          <p role="status" className="flex items-center gap-2 text-small text-muted">
            <LoaderCircle size={16} strokeWidth={1.75} className="animate-spin" aria-hidden />
            Reading your samples…
          </p>
        ) : status === "failed" ? (
          <p role="alert" className="text-small text-danger">
            {error ?? "This couldn't be built."}
          </p>
        ) : null}

        {!voice && !working && (
          <div className="flex flex-col items-start gap-3">
            <p className="text-small text-muted">
              {canBuild
                ? "Ready. Applyvue reads your samples and describes how you write."
                : `Add ${String(needed)} more ${needed === 1 ? "sample" : "samples"} to start.`}
            </p>
            {build}
          </div>
        )}

        {voice && (
          <form
            key={JSON.stringify(voice)}
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              const data = new FormData(e.currentTarget);
              startTransition(() => {
                run(data);
              });
            }}
          >
            <p className="text-caption text-muted">
              Learned from {builtFrom} {builtFrom === 1 ? "sample" : "samples"}. Change anything;
              drafts follow what is here.
            </p>
            <Field label="Tone">
              <textarea
                name="tone"
                rows={2}
                defaultValue={voice.tone}
                maxLength={300}
                className={`${input} py-2`}
              />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Sentence length">
                <input
                  name="sentenceLength"
                  defaultValue={voice.sentenceLength}
                  maxLength={120}
                  className={`${input} h-10`}
                />
              </Field>
              <Field label="Emoji">
                <select name="emoji" defaultValue={voice.emoji} className={`${input} h-10`}>
                  <option value="never">Never</option>
                  <option value="sometimes">Now and then</option>
                  <option value="often">Often</option>
                </select>
              </Field>
              <Field label="Openings" hint="(one per line)">
                <textarea
                  name="openings"
                  rows={3}
                  defaultValue={voice.openings.join("\n")}
                  className={`${input} py-2`}
                />
              </Field>
              <Field label="Sign-offs" hint="(one per line)">
                <textarea
                  name="signOffs"
                  rows={3}
                  defaultValue={voice.signOffs.join("\n")}
                  className={`${input} py-2`}
                />
              </Field>
              <Field label="Phrases you use" hint="(one per line)">
                <textarea
                  name="usePhrases"
                  rows={4}
                  defaultValue={voice.usePhrases.join("\n")}
                  className={`${input} py-2`}
                />
              </Field>
              <Field label="Phrases to avoid" hint="(never in drafts)">
                <textarea
                  name="avoidPhrases"
                  rows={4}
                  defaultValue={voice.avoidPhrases.join("\n")}
                  className={`${input} py-2`}
                />
              </Field>
            </div>
            <Field label="Your rules" hint="(one per line, drafts follow them)">
              <textarea
                name="rules"
                rows={3}
                defaultValue={voice.rules.join("\n")}
                className={`${input} py-2`}
              />
            </Field>
            {state.status === "error" && (
              <p role="alert" className="text-small text-danger">
                {state.message}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <Button type="submit" variant="primary" disabled={saving}>
                {saving ? "Saving…" : "Save voice"}
              </Button>
              {build}
            </div>
          </form>
        )}
      </div>
    </Card>
  );
}
