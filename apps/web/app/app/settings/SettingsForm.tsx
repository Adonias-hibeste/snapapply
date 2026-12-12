"use client";

import { startTransition, useActionState, useState, type ReactNode } from "react";
import { Button } from "@applyvue/ui/Button";
import type { SettingsState } from "@/lib/settings/actions";

/** A settings form: saves with the action, says "Saved." or what went wrong. */
export function SettingsForm({
  action,
  children,
  prepare,
}: {
  action: (prev: SettingsState, form: FormData) => Promise<SettingsState>;
  children: ReactNode;
  prepare?: (form: FormData) => Promise<FormData>;
}) {
  const [state, run, pending] = useActionState<SettingsState, FormData>(action, {
    status: "idle",
  });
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
      <div className="flex items-center gap-3">
        <Button type="submit" variant="primary" disabled={pending || busy}>
          {pending || busy ? "Saving…" : "Save"}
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
