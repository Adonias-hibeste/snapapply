"use client";

import { startTransition, useActionState, useEffect, useRef, useTransition } from "react";
import { Trash2 } from "lucide-react";
import { Button } from "@applyvue/ui/Button";
import { Card } from "@applyvue/ui/Card";
import { useToast } from "@applyvue/ui/toast";
import { addSample, deleteSample, type VoiceState } from "@/lib/voice/actions";
import { channelLabel } from "@/lib/stages";

const input =
  "w-full rounded-card border border-border bg-surface px-3 text-body outline-none transition-colors placeholder:text-muted focus:border-accent";
const CHANNELS = [
  "general",
  "email",
  "upwork",
  "linkedin_message",
  "linkedin_note",
  "chat",
  "followup",
  "reply",
];
const LABELS: Record<string, string> = { followup: "Follow-up", reply: "Reply" };

function Remove({ id }: { id: string }) {
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      aria-label="Remove this sample"
      disabled={pending}
      className="text-muted hover:text-danger"
      onClick={() => {
        start(() => deleteSample(id));
      }}
    >
      <Trash2 size={16} strokeWidth={1.75} aria-hidden />
    </button>
  );
}

export function Samples({ samples }: { samples: { id: string; channel: string; body: string }[] }) {
  const [state, run, pending] = useActionState<VoiceState, FormData>(addSample, {
    status: "idle",
  });
  const ref = useRef<HTMLFormElement>(null);
  const toast = useToast();
  useEffect(() => {
    if (state.status === "saved") {
      ref.current?.reset();
      toast("Sample added.");
    }
  }, [state, toast]);

  return (
    <section className="flex flex-col gap-4">
      <Card title="Add a message you wrote">
        <form
          ref={ref}
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            startTransition(() => {
              run(data);
            });
          }}
        >
          <textarea
            name="body"
            required
            rows={6}
            maxLength={20000}
            aria-label="Your message"
            placeholder="Paste a proposal, an email or a reply you sent. Your own words, not a template."
            className={`${input} py-2`}
          />
          <div className="flex flex-wrap items-center gap-2">
            <select name="channel" aria-label="Where you sent it" className={`${input} h-9 w-auto`}>
              {CHANNELS.map((c) => (
                <option key={c} value={c}>
                  {LABELS[c] ?? (c === "general" ? "Anywhere" : channelLabel(c))}
                </option>
              ))}
            </select>
            <Button type="submit" variant="primary" disabled={pending}>
              {pending ? "Saving…" : "Add sample"}
            </Button>
          </div>
          {state.status === "error" && (
            <p role="alert" className="text-small text-danger">
              {state.message}
            </p>
          )}
        </form>
      </Card>

      <div className="flex flex-col gap-2">
        <h2 className="text-small font-semibold">
          Your samples <span className="font-normal text-muted">({samples.length})</span>
        </h2>
        {samples.length === 0 && (
          <p className="text-small text-muted">None yet. Three or more give a good picture.</p>
        )}
        <ul className="flex flex-col gap-2">
          {samples.map((s) => (
            <li key={s.id} className="flex gap-3 rounded-card border border-border bg-surface p-3">
              <div className="min-w-0 flex-1">
                <p className="text-caption text-muted">
                  {LABELS[s.channel] ??
                    (s.channel === "general" ? "Anywhere" : channelLabel(s.channel))}
                </p>
                <p className="line-clamp-3 whitespace-pre-wrap text-small">{s.body}</p>
              </div>
              <Remove id={s.id} />
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
