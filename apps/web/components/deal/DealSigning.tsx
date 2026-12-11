"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Download, PenLine } from "lucide-react";
import { Button } from "@applyvue/ui/Button";
import { CONSENT_TEXT } from "@applyvue/core/deal/sign";
import type { DealSendInfo } from "@/lib/deal/data";
import { retrySignedPdf, signAsFreelancer } from "@/lib/deal/share";
import { longDate } from "@/lib/format";
import { SignaturePad, type SignatureValue } from "./SignaturePad";

/**
 * Signing on the deal pack: who has signed the newest version, your own signature, and the
 * signed copy, which stays here even if the client's link is turned off.
 */
export function DealSigning({
  applicationId,
  send,
  profileName,
}: {
  applicationId: string;
  send: DealSendInfo;
  profileName: string | null;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(profileName ?? "");
  const [sig, setSig] = useState<SignatureValue>({ method: "typed", drawing: null });
  const [agree, setAgree] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const client = send.signatures.find((s) => s.party === "client");
  const mine = send.signatures.find((s) => s.party === "freelancer");
  const ready = name.trim() !== "" && agree && (sig.method === "typed" || sig.drawing !== null);
  const base = `/app/applications/${applicationId}/deal/signed/${send.id}`;

  return (
    <div className="flex flex-col gap-2 border-t border-border pt-3">
      <h3 className="flex items-center gap-1.5 font-semibold">
        {send.completedAt ? (
          <>
            <CheckCircle2 size={14} className="text-success" aria-hidden /> Version {String(send.n)}{" "}
            signed by both
          </>
        ) : (
          <>
            <PenLine size={14} aria-hidden /> Signatures for version {String(send.n)}
          </>
        )}
      </h3>
      <ul className="flex flex-col gap-0.5 text-muted">
        <li>
          Client:{" "}
          {client
            ? `${client.name} (${client.email}), ${longDate(client.signedAt)}`
            : "not signed yet"}
        </li>
        <li>You: {mine ? `${mine.name}, ${longDate(mine.signedAt)}` : "not signed yet"}</li>
      </ul>
      {send.frozenAt && (
        <div className="flex flex-wrap gap-3">
          {send.pdfStatus === "ready" && (
            <a
              href={`${base}/pdf`}
              className="inline-flex items-center gap-1 font-medium text-accent underline-offset-2 hover:underline"
            >
              <Download size={14} aria-hidden /> Signed PDF
            </a>
          )}
          <a
            href={`${base}/documents`}
            className="inline-flex items-center gap-1 text-accent underline-offset-2 hover:underline"
          >
            <Download size={14} aria-hidden /> Signed documents
          </a>
          <a
            href={`${base}/certificate`}
            className="inline-flex items-center gap-1 text-accent underline-offset-2 hover:underline"
          >
            <Download size={14} aria-hidden /> Certificate
          </a>
        </div>
      )}
      {(send.pdfStatus === "pending" || send.pdfStatus === "rendering") && (
        <p className="text-caption text-muted">
          Making the signed PDF. It shows here within a minute or two.
        </p>
      )}
      {send.pdfStatus === "failed" && (
        <p className="flex flex-wrap items-center gap-2 text-caption text-danger">
          The PDF couldn&apos;t be made. The signed copies went by email as HTML.
          <button
            type="button"
            className="text-accent hover:underline"
            disabled={pending}
            onClick={() => {
              start(async () => {
                const r = await retrySignedPdf(applicationId, send.id);
                if (r.ok) router.refresh();
                else setError(r.error);
              });
            }}
          >
            Try again
          </button>
        </p>
      )}
      {send.completedAt && (
        <p className="text-caption text-muted">
          Changes from now on need a new version, signed again by both.
        </p>
      )}

      {!mine &&
        (open ? (
          <form
            className="flex flex-col gap-2 rounded-input border border-border p-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (!ready) return;
              setError(null);
              start(async () => {
                const r = await signAsFreelancer(applicationId, send.id, {
                  name,
                  method: sig.method,
                  drawing: sig.drawing,
                });
                if (!r.ok) {
                  setError(r.error);
                  return;
                }
                setOpen(false);
                router.refresh();
              });
            }}
          >
            <label className="flex flex-col gap-1">
              Your full name
              <input
                className="h-9 rounded-input border border-border bg-surface px-2 text-body"
                value={name}
                maxLength={120}
                disabled={pending}
                onChange={(e) => {
                  setName(e.target.value);
                }}
              />
            </label>
            <SignaturePad name={name} value={sig} onChange={setSig} disabled={pending} />
            <label className="flex items-start gap-2">
              <input
                type="checkbox"
                className="mt-1"
                checked={agree}
                disabled={pending}
                onChange={(e) => {
                  setAgree(e.target.checked);
                }}
              />
              <span>{CONSENT_TEXT}</span>
            </label>
            {!send.frozenAt && (
              <p className="text-caption text-muted">
                Signing first fixes this version, including the add-ons the client has picked so
                far.
              </p>
            )}
            {error && (
              <p role="alert" className="text-danger">
                {error}
              </p>
            )}
            <div className="flex gap-2">
              <Button type="submit" variant="primary" disabled={pending || !ready}>
                {pending ? "Signing…" : "Sign"}
              </Button>
              <Button
                variant="ghost"
                disabled={pending}
                onClick={() => {
                  setOpen(false);
                }}
              >
                Cancel
              </Button>
            </div>
          </form>
        ) : (
          <Button
            icon={PenLine}
            className="self-start"
            onClick={() => {
              setOpen(true);
            }}
          >
            Sign version {String(send.n)}
          </Button>
        ))}
    </div>
  );
}
