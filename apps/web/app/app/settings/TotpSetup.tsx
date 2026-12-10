"use client";

import { useState, useTransition } from "react";
import { Button } from "@applyvue/ui/Button";
import { startTotpEnrollment, verifyTotp, type Enrollment } from "@/lib/account/actions";

export function TotpSetup() {
  const [enrollment, setEnrollment] = useState<Enrollment | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  if (!enrollment) {
    return (
      <div className="flex flex-wrap items-center gap-3">
        <p className="flex-1 text-small text-muted">
          Off. Add a code from an authenticator app (1Password, Google Authenticator, Authy) to
          every new sign-in.
        </p>
        <Button
          disabled={pending}
          onClick={() => {
            start(async () => {
              const result = await startTotpEnrollment();
              if ("error" in result) setError(result.error);
              else setEnrollment(result);
            });
          }}
        >
          Set up
        </Button>
        {error && (
          <p role="alert" className="w-full text-small text-danger">
            {error}
          </p>
        )}
      </div>
    );
  }

  return (
    <form
      className="grid gap-5 sm:grid-cols-[auto_1fr]"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const result = await verifyTotp(enrollment.factorId, code);
          if (!result.ok) setError(result.error);
        });
      }}
    >
      {/* Supabase returns the QR code as an SVG data URL. */}
      <img
        src={enrollment.qrSvg}
        alt="QR code for your authenticator app"
        width={168}
        height={168}
        className="rounded-card bg-white p-2"
      />
      <div className="space-y-3">
        <p className="text-small text-muted">
          Scan the code with your authenticator app, or enter this key:{" "}
          <code className="break-all font-mono text-text">{enrollment.secret}</code>
        </p>
        <label className="block">
          <span className="mb-1.5 block text-small font-medium">6-digit code</span>
          <input
            value={code}
            onChange={(e) => {
              setCode(e.target.value.replace(/\D/g, "").slice(0, 6));
            }}
            inputMode="numeric"
            autoComplete="one-time-code"
            required
            pattern="\d{6}"
            className="h-10 w-40 rounded-card border border-border bg-surface px-3 font-mono text-body tracking-[0.2em] outline-none focus:border-accent"
          />
        </label>
        <Button type="submit" variant="primary" disabled={pending || code.length !== 6}>
          {pending ? "Checking…" : "Turn on"}
        </Button>
        {error && (
          <p role="alert" className="text-small text-danger">
            {error}
          </p>
        )}
      </div>
    </form>
  );
}
