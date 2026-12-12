"use client";

import { useState, useTransition } from "react";
import { setReminderEmail } from "@/lib/settings/actions";

/** Follow-up reminder emails, saved as soon as the box changes (M6 step 3). */
export function NotificationsForm({ reminderEmail }: { reminderEmail: boolean }) {
  const [on, setOn] = useState(reminderEmail);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex items-start gap-3">
        <input
          type="checkbox"
          checked={on}
          disabled={pending}
          onChange={(e) => {
            const next = e.target.checked;
            setOn(next);
            setError(null);
            start(async () => {
              const r = await setReminderEmail(next);
              if (r.status === "error") {
                setOn(!next);
                setError(r.message);
              }
            });
          }}
          className="mt-0.5 size-4 accent-[var(--accent)]"
        />
        <span>
          <span className="block font-medium">Email me when a follow-up is due</span>
          <span className="block text-caption text-muted">
            Sent to your sign-in address, from 9:00 your time. Telegram reminders come too once it
            is connected.
          </span>
        </span>
      </label>
      <p className="text-muted">
        Client activity on deals and proof pages, finished drafts and job reads always show in the
        bell at the top of the menu.
      </p>
      {error && (
        <p role="alert" className="text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
