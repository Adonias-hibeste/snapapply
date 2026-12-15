"use client";

import { useState } from "react";
import { CheckCircle2, Download, PenLine } from "lucide-react";
import { Button } from "@applyvue/ui/Button";
import { CONSENT_TEXT, drawingSvg } from "@applyvue/core/deal/sign";
import type { ShownSignature } from "@/lib/deal/client";
import { longDate } from "@/lib/format";
import { SignaturePad, type SignatureValue } from "@/components/deal/SignaturePad";
import { requestSignCode, signDeal, type ClientResult } from "./actions";

const SCRIPT = `"Snell Roundhand","Segoe Script","Brush Script MT",cursive`;
const input = "h-9 rounded-input border border-border bg-surface px-2 text-body";

/** Who has signed this version, who still has to, and the signed copy once there is one. */
export function SignatureStatus({
  token,
  freelancer,
  signatures,
  completedAt,
  sha256,
  pdfReady,
}: {
  token: string;
  freelancer: string;
  signatures: ShownSignature[];
  completedAt: string | null;
  sha256: string | null;
  pdfReady: boolean;
}) {
  const client = signatures.find((s) => s.party === "client");
  const mine = signatures.find((s) => s.party === "freelancer");
  return (
    <section
      aria-label="Signatures"
      className="flex flex-col gap-3 rounded-card border border-border bg-surface p-4"
    >
      <h2 className="flex items-center gap-2 text-body font-semibold">
        {completedAt ? (
          <>
            <CheckCircle2 size={18} className="text-success" aria-hidden /> Signed by both on{" "}
            {longDate(completedAt)}
          </>
        ) : (
          <>
            <PenLine size={18} aria-hidden /> Signatures
          </>
        )}
      </h2>
      <ul className="grid gap-3 sm:grid-cols-2">
        <SignatureLine label="Client" sig={client} />
        <SignatureLine label={freelancer} sig={mine} />
      </ul>
      {sha256 && (
        <div className="flex flex-col gap-1 text-small">
          <div className="flex flex-wrap gap-3">
            {pdfReady && (
              <a
                href={`/d/${token}/signed/pdf`}
                className="inline-flex items-center gap-1 font-medium text-accent underline-offset-2 hover:underline"
              >
                <Download size={14} aria-hidden /> Signed PDF
              </a>
            )}
            <a
              href={`/d/${token}/signed/documents`}
              className="inline-flex items-center gap-1 text-accent underline-offset-2 hover:underline"
            >
              <Download size={14} aria-hidden /> Signed documents
            </a>
            <a
              href={`/d/${token}/signed/certificate`}
              className="inline-flex items-center gap-1 text-accent underline-offset-2 hover:underline"
            >
              <Download size={14} aria-hidden /> Signature certificate
            </a>
          </div>
          <p className="break-all text-caption text-muted">
            SHA-256 of the signed documents: <span className="font-mono">{sha256}</span>
          </p>
        </div>
      )}
    </section>
  );
}

function SignatureLine({ label, sig }: { label: string; sig: ShownSignature | undefined }) {
  return (
    <li className="flex flex-col gap-1 rounded-input border border-border px-3 py-2">
      <span className="text-caption text-muted">{label}</span>
      {sig ? (
        <>
          {sig.method === "drawn" && sig.drawing ? (
            <span
              className="h-12 text-[#1a1a1a] [&>svg]:h-12 [&>svg]:w-auto"
              // A path checked by core and the database, drawn by core.
              dangerouslySetInnerHTML={{ __html: drawingSvg(sig.drawing, "currentColor") }}
            />
          ) : (
            <span className="text-[22px] leading-tight" style={{ fontFamily: SCRIPT }}>
              {sig.name}
            </span>
          )}
          <span className="text-caption text-muted">
            {sig.name} · {longDate(sig.signedAt)}
          </span>
        </>
      ) : (
        <span className="text-small text-muted">Not signed yet</span>
      )}
    </li>
  );
}

/**
 * The client signs: name, email, a typed or drawn signature, consent, then the code sent to that
 * email. Nothing is signed until the code is checked.
 */
export function SignForm({
  token,
  sendId,
  freelancer,
  total,
  addons,
  frozen,
  freelancerSigned,
  onDone,
  onError,
}: {
  token: string;
  sendId: string;
  freelancer: string;
  total: string;
  addons: string[];
  /** Already signed by the freelancer: add-ons are fixed. */
  frozen: boolean;
  freelancerSigned: boolean;
  onDone: () => void;
  onError: (r: Extract<ClientResult, { ok: false }>) => void;
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [sig, setSig] = useState<SignatureValue>({ method: "typed", drawing: null });
  const [agree, setAgree] = useState(false);
  const [code, setCode] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [demoCode, setDemoCode] = useState(false);
  const [busy, setBusy] = useState(false);

  const signatureReady = sig.method === "typed" ? name.trim() !== "" : sig.drawing !== null;
  const ready = name.trim() !== "" && email.trim() !== "" && signatureReady && agree;

  const run = async (fn: () => Promise<ClientResult>, then: () => void) => {
    setBusy(true);
    const r = await fn();
    setBusy(false);
    if (r.ok) then();
    else onError(r);
  };

  return (
    <form
      className="flex flex-col gap-3 rounded-card border border-border bg-surface p-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!ready) return;
        if (!sentTo) {
          setBusy(true);
          void requestSignCode(token, sendId, email).then((r) => {
            setBusy(false);
            if (!r.ok) {
              onError(r);
              return;
            }
            setSentTo(email.trim().toLowerCase());
            // The demo emails nothing: the code comes back and is filled in (D88).
            if (r.demoCode) {
              setCode(r.demoCode);
              setDemoCode(true);
            }
          });
          return;
        }
        void run(
          () =>
            signDeal(token, sendId, {
              email: sentTo,
              code,
              name,
              method: sig.method,
              drawing: sig.drawing,
              addons,
            }),
          onDone,
        );
      }}
    >
      <h2 className="text-body font-semibold">Sign this proposal</h2>
      <label className="flex flex-col gap-1 text-small">
        Your full name
        <input
          className={input}
          value={name}
          maxLength={120}
          autoComplete="name"
          disabled={busy}
          onChange={(e) => {
            setName(e.target.value);
          }}
        />
      </label>
      <label className="flex flex-col gap-1 text-small">
        Your email
        <input
          className={input}
          type="email"
          value={email}
          maxLength={254}
          autoComplete="email"
          disabled={busy || sentTo !== null}
          onChange={(e) => {
            setEmail(e.target.value);
          }}
        />
      </label>
      <SignaturePad name={name} value={sig} onChange={setSig} disabled={busy} />
      <label className="flex items-start gap-2 text-small">
        <input
          type="checkbox"
          className="mt-1"
          checked={agree}
          disabled={busy}
          onChange={(e) => {
            setAgree(e.target.checked);
          }}
        />
        <span>
          {CONSENT_TEXT} This accepts the proposal from {freelancer} for {total}
          {frozen ? "" : ", with the add-ons ticked above"}.
        </span>
      </label>

      {sentTo && (
        <label className="flex flex-col gap-1 text-small">
          {demoCode
            ? "Demo: no email was sent. The code is filled in for you."
            : `The 6-digit code we sent to ${sentTo}`}
          <input
            className={`${input} w-32 font-mono tracking-widest`}
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="\d{6}"
            maxLength={6}
            value={code}
            disabled={busy}
            onChange={(e) => {
              setCode(e.target.value.replace(/\D/g, ""));
            }}
          />
        </label>
      )}
      <Button
        type="submit"
        variant="primary"
        disabled={busy || !ready || (sentTo !== null && code.length !== 6)}
      >
        {busy ? "One moment…" : sentTo ? "Sign" : "Email me a code"}
      </Button>
      {sentTo && (
        <button
          type="button"
          className="self-start text-caption text-muted hover:text-text"
          disabled={busy}
          onClick={() => {
            setSentTo(null);
            setCode("");
          }}
        >
          Use another email or send a new code
        </button>
      )}
      <p className="text-caption text-muted">
        {freelancerSigned
          ? `${freelancer} has signed. You both get the signed PDF by email once you sign.`
          : `You both get the signed PDF by email once ${freelancer} has signed too.`}
      </p>
    </form>
  );
}
