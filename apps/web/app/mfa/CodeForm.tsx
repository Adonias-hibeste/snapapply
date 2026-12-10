"use client";

import { useActionState } from "react";
import { Button } from "@applyvue/ui/Button";
import { passTotpChallenge } from "@/lib/account/actions";

export function CodeForm() {
  const [state, submit, pending] = useActionState(passTotpChallenge, {});
  return (
    <form action={submit} className="mt-8 space-y-3">
      <input
        name="code"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="\d{6}"
        maxLength={6}
        required
        autoFocus
        aria-label="6-digit code"
        className="h-12 w-full rounded-card border border-border bg-surface text-center font-mono text-title tracking-[0.4em] outline-none focus:border-accent"
      />
      <Button type="submit" variant="primary" className="w-full" disabled={pending}>
        {pending ? "Checking…" : "Continue"}
      </Button>
      {state.error && (
        <p role="alert" className="text-small text-danger">
          {state.error}
        </p>
      )}
    </form>
  );
}
