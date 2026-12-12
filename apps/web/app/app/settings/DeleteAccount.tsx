"use client";

import { useState, useTransition } from "react";
import { Button } from "@applyvue/ui/Button";
import { deleteAccount, sendDeletionCode } from "@/lib/account/deletion";

const FIELD =
  "h-10 rounded-card border border-border bg-surface px-3 text-body outline-none focus:border-accent";

/**
 * Delete account (M6 step 5, D81): says what goes, then asks for the email typed out and a fresh
 * code (authenticator app, or one emailed here when there is none).
 */
export function DeleteAccount({
  email,
  hasTotp,
  paid,
}: {
  email: string;
  hasTotp: boolean;
  paid: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const matches = typed.trim().toLowerCase() === email.toLowerCase();

  if (!open) {
    return (
      <div className="flex flex-col gap-3 text-small">
        <p className="text-muted">
          Deletes your account and everything in it, for good: applications, drafts, deals and
          signed copies, your library, uploaded files, exports and your sign-in.
          {paid && " Your Pro subscription is cancelled at once, with no further charges."} Export
          your data first if you want a copy.
        </p>
        <div>
          <Button
            onClick={() => {
              setOpen(true);
            }}
          >
            Delete account…
          </Button>
        </div>
      </div>
    );
  }

  return (
    <form
      className="flex flex-col gap-4 text-small"
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        start(async () => {
          const r = await deleteAccount(typed, code);
          // On success the action sends the browser to the sign-in page.
          if (!r.ok) setError(r.error);
        });
      }}
    >
      <p role="note" className="rounded-card border border-danger/40 p-3 text-danger">
        This can&apos;t be undone. Nothing can be recovered afterwards, by you or by us.
      </p>
      <label className="flex flex-col gap-1">
        <span>
          Type your email, <strong className="break-all">{email}</strong>, to confirm
        </span>
        <input
          value={typed}
          onChange={(e) => {
            setTyped(e.target.value);
          }}
          autoComplete="off"
          spellCheck={false}
          className={`${FIELD} w-full max-w-sm`}
        />
      </label>
      <div className="flex flex-col gap-1">
        <label className="flex flex-col gap-1">
          <span>{hasTotp ? "Code from your authenticator app" : "Code we email you"}</span>
          <input
            value={code}
            onChange={(e) => {
              setCode(e.target.value.replace(/\D/g, "").slice(0, 6));
            }}
            inputMode="numeric"
            autoComplete="one-time-code"
            className={`${FIELD} w-40 font-mono tracking-[0.2em]`}
          />
        </label>
        {!hasTotp && (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              disabled={pending}
              onClick={() => {
                setError(null);
                start(async () => {
                  const r = await sendDeletionCode();
                  if (r.ok) setSent(true);
                  else setError(r.error);
                });
              }}
            >
              {sent ? "Send a new code" : "Email me a code"}
            </Button>
            {sent && (
              <span role="status" className="text-muted">
                Sent to {email}. It works for ten minutes.
              </span>
            )}
          </div>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          type="submit"
          variant="primary"
          disabled={pending || !matches || code.length !== 6}
          className="bg-danger text-white"
        >
          {pending ? "Deleting…" : "Delete my account"}
        </Button>
        <Button
          type="button"
          variant="ghost"
          disabled={pending}
          onClick={() => {
            setOpen(false);
            setTyped("");
            setCode("");
            setError(null);
          }}
        >
          Cancel
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-danger">
          {error}
        </p>
      )}
    </form>
  );
}
