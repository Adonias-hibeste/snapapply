"use client";

import { startTransition, useActionState, useState, type ReactNode } from "react";
import { Button } from "@applyvue/ui/Button";
import { Card } from "@applyvue/ui/Card";
import {
  saveAbout,
  saveBrand,
  saveProjects,
  saveSamples,
  skipOnboarding,
  type StepState,
} from "@/lib/onboarding/actions";
import { CURRENCIES } from "@/lib/onboarding/options";
import { BrandFields } from "@/components/brand/BrandFields";
import { shrinkImage } from "@/lib/shrinkImage";

const input =
  "w-full rounded-card border border-border bg-surface px-3 text-body outline-none transition-colors placeholder:text-muted focus:border-accent";

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-small font-medium">{label}</span>
      {children}
      {hint && <span className="text-caption text-muted">{hint}</span>}
    </label>
  );
}

/** A step's form: the server action saves and moves on, or returns a plain-language error. */
function StepForm({
  action,
  submit,
  children,
  prepare,
}: {
  action: (prev: StepState, form: FormData) => Promise<StepState>;
  submit: string;
  children: ReactNode;
  prepare?: (form: FormData) => Promise<FormData>;
}) {
  const [state, run, pending] = useActionState<StepState, FormData>(action, { status: "idle" });
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        setBusy(true);
        void (prepare ? prepare(data) : Promise.resolve(data))
          .then((ready) => {
            startTransition(() => {
              run(ready);
            });
          })
          .finally(() => {
            setBusy(false);
          });
      }}
    >
      {children}
      {state.status === "error" && (
        <p role="alert" className="text-small text-danger">
          {state.message}
        </p>
      )}
      <Button type="submit" disabled={pending || busy} className="self-start">
        {pending || busy ? "Saving…" : submit}
      </Button>
    </form>
  );
}

export function AboutStep(props: {
  name: string;
  headline: string;
  skills: string[];
  rate: string;
  currency: string;
}) {
  // The browser knows the user's time zone; follow-up reminders use it.
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return (
    <StepForm action={saveAbout} submit="Next">
      <Card>
        <div className="flex flex-col gap-4">
          <input type="hidden" name="timezone" value={timezone} />
          <Field label="Your name">
            <input
              name="name"
              required
              maxLength={80}
              defaultValue={props.name}
              className={`${input} h-10`}
            />
          </Field>
          <Field label="What you do" hint="How you'd introduce yourself to a client.">
            <input
              name="headline"
              required
              maxLength={160}
              defaultValue={props.headline}
              placeholder="Flutter developer for booking and delivery apps"
              className={`${input} h-10`}
            />
          </Field>
          <Field label="Skills" hint="Comma separated. Only what you'd be happy to be tested on.">
            <input
              name="skills"
              required
              defaultValue={props.skills.join(", ")}
              placeholder="Flutter, Supabase, Firebase, Figma"
              className={`${input} h-10`}
            />
          </Field>
          <div className="grid grid-cols-[1fr_auto] gap-3">
            <Field label="Hourly rate" hint="Optional. Only you see it.">
              <input
                name="rate"
                inputMode="decimal"
                defaultValue={props.rate}
                placeholder="35"
                className={`${input} h-10`}
              />
            </Field>
            <Field label="Currency">
              <select name="currency" defaultValue={props.currency} className={`${input} h-10`}>
                {CURRENCIES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </Field>
          </div>
        </div>
      </Card>
    </StepForm>
  );
}

export function ProjectsStep() {
  const [count, setCount] = useState(1);
  return (
    <StepForm action={saveProjects} submit="Next">
      {Array.from({ length: count }, (_, i) => (
        <Card key={i} title={`Project ${String(i + 1)}`}>
          <div className="flex flex-col gap-4">
            <Field label="Name">
              <input
                name={`title${String(i)}`}
                required={i === 0}
                maxLength={120}
                placeholder="SalonBook"
                className={`${input} h-10`}
              />
            </Field>
            <Field label="What you built" hint="One or two true sentences. Drafts quote this.">
              <textarea
                name={`built${String(i)}`}
                required={i === 0}
                rows={2}
                maxLength={2000}
                placeholder="A booking app for a salon chain, with reminders and payments"
                className={`${input} py-2`}
              />
            </Field>
            <Field label="Stack" hint="Comma separated. Jobs are matched on these words.">
              <input
                name={`stack${String(i)}`}
                placeholder="Flutter, Supabase, Stripe"
                className={`${input} h-10`}
              />
            </Field>
          </div>
        </Card>
      ))}
      {count < 3 && (
        <button
          type="button"
          className="self-start text-small text-accent hover:underline"
          onClick={() => {
            setCount((n) => n + 1);
          }}
        >
          Add another project
        </button>
      )}
    </StepForm>
  );
}

export function VoiceStep() {
  return (
    <StepForm action={saveSamples} submit="Next">
      {[0, 1, 2].map((i) => (
        <Field key={i} label={`Message ${String(i + 1)}`}>
          <textarea
            name={`sample${String(i)}`}
            rows={4}
            maxLength={20_000}
            placeholder={
              i === 0 ? "Hi Sam, thanks for the details. I've built two booking apps…" : ""
            }
            className={`${input} py-2`}
          />
        </Field>
      ))}
      <p className="text-caption text-muted">
        Leave them empty to skip. You can add more on the Voice page.
      </p>
    </StepForm>
  );
}

export function BrandStep({ accent, font }: { accent: string; font: string }) {
  return (
    <StepForm
      action={saveBrand}
      submit="Next"
      prepare={async (form) => {
        // Big photos are scaled down in the browser first, to stay under the upload limit.
        const logo = form.get("logo");
        if (logo instanceof File && logo.size > 0) form.set("logo", await shrinkImage(logo));
        return form;
      }}
    >
      <Card>
        <BrandFields accent={accent} font={font} />
      </Card>
    </StepForm>
  );
}

export function SkipLink() {
  return (
    <form action={skipOnboarding}>
      <button type="submit" className="text-small text-muted hover:text-text">
        Skip setup for now
      </button>
    </form>
  );
}
