"use client";

import { useActionState } from "react";
import { Button } from "@applyvue/ui/Button";
import { saveWorkspaceSettings, type WorkspaceSettingsState } from "@/lib/app/actions";

const input =
  "h-10 w-full rounded-card border border-border bg-surface px-3 text-body outline-none transition-colors placeholder:text-muted focus:border-accent";

export function WorkspaceForm({
  followupDays,
  noteLimit,
  tone,
}: {
  followupDays: number[];
  noteLimit: number;
  tone: string;
}) {
  const [state, save, pending] = useActionState<WorkspaceSettingsState, FormData>(
    saveWorkspaceSettings,
    {
      status: "idle",
    },
  );
  return (
    <form action={save} className="grid gap-4 sm:grid-cols-2">
      <label className="block">
        <span className="mb-1.5 block text-small font-medium">Follow-up days</span>
        <input
          name="followupDays"
          defaultValue={state.values?.followupDays ?? followupDays.join(", ")}
          inputMode="numeric"
          className={input}
        />
        <span className="mt-1 block text-caption text-muted">
          Days after sending, like 2, 5, 10.
        </span>
      </label>
      <label className="block">
        <span className="mb-1.5 block text-small font-medium">LinkedIn note limit</span>
        <input
          name="noteLimit"
          type="number"
          min={100}
          max={1000}
          defaultValue={state.values?.noteLimit ?? noteLimit}
          className={input}
        />
        <span className="mt-1 block text-caption text-muted">
          Characters. Set it to your LinkedIn plan's limit.
        </span>
      </label>
      <label className="block sm:col-span-2">
        <span className="mb-1.5 block text-small font-medium">Default tone</span>
        <input
          name="tone"
          defaultValue={state.values?.tone ?? tone}
          maxLength={200}
          placeholder="friendly and professional"
          className={input}
        />
      </label>
      <div className="flex items-center gap-3 sm:col-span-2">
        <Button type="submit" variant="primary" disabled={pending}>
          {pending ? "Saving…" : "Save"}
        </Button>
        {state.status === "saved" && (
          <p role="status" className="text-small text-success">
            Saved.
          </p>
        )}
        {state.status === "error" && (
          <p role="alert" className="text-small text-danger">
            {state.message}
          </p>
        )}
      </div>
    </form>
  );
}
