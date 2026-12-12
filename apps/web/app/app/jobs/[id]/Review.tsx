"use client";

import { startTransition, useActionState, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CircleAlert, LoaderCircle } from "lucide-react";
import { parseBudget } from "@applyvue/core/budget";
import type { CaptureEdits } from "@applyvue/core/capture";
import { Button } from "@applyvue/ui/Button";
import {
  discardCapture,
  readCaptureAgain,
  saveCapture,
  type CaptureState,
} from "@/lib/capture/actions";
import { CHANNELS } from "@/lib/stages";
import { PlansLink } from "@/components/PlansLink";

export interface ReviewJob {
  id: string;
  status: "pending" | "reading" | "done" | "failed";
  error: string | null;
  edits: CaptureEdits | null;
  unsure: string[];
  unreadable: string[];
  notAJob: boolean;
}

const input =
  "w-full rounded-card border bg-surface px-3 text-body outline-none transition-colors placeholder:text-muted focus:border-accent";
const POLL_MS = 2000;

function Field({
  label,
  name,
  unsure,
  children,
}: {
  label: string;
  name: string;
  unsure: string[];
  children: (className: string) => React.ReactNode;
}) {
  const check = unsure.includes(name);
  return (
    <label className="flex flex-col gap-1.5">
      <span className="flex items-center gap-1.5 text-small font-medium">
        {label}
        {check && (
          <span className="inline-flex items-center gap-1 text-caption font-normal text-warning">
            <CircleAlert size={12} strokeWidth={2} aria-hidden />
            check this
          </span>
        )}
      </span>
      {children(`${input} ${check ? "border-warning" : "border-border"}`)}
    </label>
  );
}

/** The budget as the post writes it, with how Applyvue reads it underneath. */
function BudgetInput({ defaultValue, className }: { defaultValue: string; className: string }) {
  const [value, setValue] = useState(defaultValue);
  const b = parseBudget(value);
  const money = (n: number) => n.toLocaleString("en", { maximumFractionDigits: 2 });
  const amount = b
    ? `${b.min !== null ? `${money(b.min)}–` : ""}${b.max !== null ? money(b.max) : ""} ${b.currency ?? "(no currency)"}`
    : "";
  const kind = b
    ? { hourly: "per hour", fixed: "fixed price", unknown: "other period" }[b.type]
    : "";
  return (
    <>
      <input
        name="budget"
        value={value}
        onChange={(e) => {
          setValue(e.target.value);
        }}
        placeholder="Like $30-45/hr or Budget: $1,500"
        className={className}
      />
      <span className="text-caption text-muted" aria-live="polite">
        {value.trim()
          ? b
            ? `Read as ${amount}, ${kind}.`
            : "No amount found in this."
          : "Leave empty if the post gives no amount."}
      </span>
    </>
  );
}

function Discard({ id }: { id: string }) {
  const [pending, start] = useTransition();
  return (
    <Button
      type="button"
      variant="ghost"
      disabled={pending}
      onClick={() => {
        start(() => discardCapture(id));
      }}
    >
      Discard
    </Button>
  );
}

export function Review({ job }: { job: ReviewJob }) {
  const router = useRouter();
  const [state, run, saving] = useActionState<CaptureState, FormData>(
    saveCapture.bind(null, job.id),
    { status: "idle" },
  );
  const [retrying, startRetry] = useTransition();
  const [retryError, setRetryError] = useState<{ error: string; upgrade: boolean } | null>(null);
  const reading = job.status === "pending" || job.status === "reading";

  // While the worker reads, the page checks again every two seconds.
  useEffect(() => {
    if (!reading) return;
    const timer = setInterval(() => {
      router.refresh();
    }, POLL_MS);
    return () => {
      clearInterval(timer);
    };
  }, [reading, router]);

  if (reading) {
    return (
      <div
        role="status"
        className="flex items-center gap-3 rounded-card border border-border bg-surface p-4"
      >
        <LoaderCircle
          size={18}
          strokeWidth={1.75}
          className="animate-spin text-accent"
          aria-hidden
        />
        <div>
          <p className="text-small font-medium">Reading the post…</p>
          <p className="text-caption text-muted">This usually takes a few seconds.</p>
        </div>
      </div>
    );
  }

  if (job.status === "failed" || !job.edits) {
    return (
      <div className="flex flex-col gap-3 rounded-card border border-border bg-surface p-4">
        <p role="alert" className="text-small text-danger">
          {job.error ?? "This couldn't be read."}
        </p>
        <div className="flex gap-2">
          <Button
            variant="primary"
            disabled={retrying}
            onClick={() => {
              startRetry(async () => {
                setRetryError(await readCaptureAgain(job.id));
                router.refresh();
              });
            }}
          >
            Try again
          </Button>
          <Discard id={job.id} />
        </div>
        {retryError && (
          <p role="alert" className="text-small text-danger">
            {retryError.error} {retryError.upgrade && <PlansLink />}
          </p>
        )}
      </div>
    );
  }

  const e = job.edits;
  const onSubmit = (ev: React.SubmitEvent<HTMLFormElement>) => {
    ev.preventDefault();
    const data = new FormData(ev.currentTarget);
    startTransition(() => {
      run(data);
    });
  };

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      {(job.notAJob || job.unreadable.length > 0) && (
        <div className="flex flex-col gap-1 rounded-card border border-warning/40 bg-warning/10 p-3 text-small">
          {job.notAJob && <p>This doesn&apos;t look like a job post. Check it before you save.</p>}
          {job.unreadable.length > 0 && (
            <p>Couldn&apos;t read: {job.unreadable.join(", ")}. Fill these in if you can.</p>
          )}
        </div>
      )}

      <fieldset className="flex gap-2">
        <legend className="sr-only">What is this?</legend>
        {(
          [
            ["application", "A job to apply for"],
            ["message", "A message to answer"],
          ] as const
        ).map(([value, label]) => (
          <label
            key={value}
            className="flex cursor-pointer items-center gap-2 rounded-card border border-border bg-surface px-3 py-2 text-small has-checked:border-accent"
          >
            <input type="radio" name="kind" value={value} defaultChecked={e.kind === value} />
            {label}
          </label>
        ))}
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Role" name="role" unsure={job.unsure}>
          {(c) => (
            <input name="role" defaultValue={e.role} maxLength={200} className={`${c} h-10`} />
          )}
        </Field>
        <Field label="Company" name="company" unsure={job.unsure}>
          {(c) => (
            <input
              name="company"
              defaultValue={e.company}
              maxLength={200}
              className={`${c} h-10`}
            />
          )}
        </Field>
        <Field label="Contact" name="contact" unsure={job.unsure}>
          {(c) => (
            <input
              name="contact"
              defaultValue={e.contact}
              maxLength={200}
              className={`${c} h-10`}
            />
          )}
        </Field>
        <Field label="Email" name="email" unsure={job.unsure}>
          {(c) => (
            <input
              name="email"
              type="email"
              defaultValue={e.email}
              maxLength={320}
              className={`${c} h-10`}
            />
          )}
        </Field>
        <Field label="Apply via" name="channel" unsure={job.unsure}>
          {(c) => (
            <select name="channel" defaultValue={e.channel} className={`${c} h-10`}>
              {Object.entries(CHANNELS)
                .filter(([value]) => value !== "general")
                .map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
            </select>
          )}
        </Field>
        <Field label="Deadline" name="deadline" unsure={job.unsure}>
          {(c) => (
            <input
              name="deadline"
              type="date"
              defaultValue={/^\d{4}-\d{2}-\d{2}$/.test(e.deadline) ? e.deadline : ""}
              className={`${c} h-10`}
            />
          )}
        </Field>
      </div>
      <Field label="Budget or rate" name="budget" unsure={job.unsure}>
        {(c) => <BudgetInput defaultValue={e.budget} className={`${c} h-10`} />}
      </Field>
      <Field label="Link" name="link" unsure={job.unsure}>
        {(c) => <input name="link" inputMode="url" defaultValue={e.link} className={`${c} h-10`} />}
      </Field>
      <Field label="Requirements (one per line)" name="requirements" unsure={job.unsure}>
        {(c) => (
          <textarea
            name="requirements"
            rows={4}
            defaultValue={e.requirements.join("\n")}
            className={`${c} py-2`}
          />
        )}
      </Field>
      <Field label="Screening questions (one per line)" name="questions" unsure={job.unsure}>
        {(c) => (
          <textarea
            name="questions"
            rows={3}
            defaultValue={e.screeningQuestions.join("\n")}
            className={`${c} py-2`}
          />
        )}
      </Field>

      {state.status === "error" && (
        <p role="alert" className="text-small text-danger">
          {state.message}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="submit" variant="primary" disabled={saving}>
          {saving ? "Saving…" : "Add to tracker"}
        </Button>
        <Discard id={job.id} />
      </div>
    </form>
  );
}
