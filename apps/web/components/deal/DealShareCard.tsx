"use client";

import { PlansLink } from "@/components/PlansLink";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, ExternalLink, Send } from "lucide-react";
import { Button } from "@applyvue/ui/Button";
import { Card } from "@applyvue/ui/Card";
import { CopyButton } from "@applyvue/ui/CopyButton";
import type { DealState } from "@applyvue/core/deal/ops";
import type { DealShare } from "@/lib/deal/data";
import { shareDeal, turnOffDealLink } from "@/lib/deal/share";
import { longDate } from "@/lib/format";
import { ClientComments } from "./ClientComments";
import { DealDeposit } from "./DealDeposit";
import { DealLinkExpiry } from "./DealLinkExpiry";
import { DealSigning } from "./DealSigning";
import type { Proposal } from "./DealAi";

/**
 * Sharing the deal with the client. Each share is a fixed copy (a version); the client's link
 * always shows the newest, so edits here reach the client only when shared again.
 */
export function DealShareCard({
  applicationId,
  share,
  saved,
  state,
  onProposal,
  profileName,
}: {
  applicationId: string;
  share: DealShare | null;
  /** False while the deal or a document still has unsaved changes. */
  saved: boolean;
  /** The deal as shown now, for Apply with AI on a comment. */
  state: () => DealState;
  onProposal: (p: Proposal) => void;
  /** Offered as your name when you sign. */
  profileName: string | null;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [message, setMessage] = useState<{ ok: boolean; text: string; upgrade?: boolean } | null>(
    null,
  );
  const latest = share?.sends[0];
  // The newest version the client accepted, if a later one has been shared since.
  const earlier = share?.sends.find((x) => x.acceptedAt);
  // A version signed by both before the newest one: its copy stays on record.
  const earlierSigned = share?.sends.slice(1).find((x) => x.completedAt);
  // The newest version the client has agreed to: signed by both, or accepted without a contract.
  const agreed = share?.sends.find((x) => x.completedAt ?? (!x.hasContract && x.acceptedAt));

  const doShare = () => {
    setMessage(null);
    start(async () => {
      const r = await shareDeal(applicationId);
      setMessage(
        r.ok
          ? {
              ok: true,
              text: r.contractLeftOut
                ? `Version ${String(r.n)} is on the client's page, without the contract: signing online is part of Pro. You can download the contract as Word.`
                : `Version ${String(r.n)} is on the client's page.`,
              upgrade: r.contractLeftOut === true,
            }
          : { ok: false, text: r.error, upgrade: "upgrade" in r },
      );
      if (r.ok) router.refresh();
    });
  };

  const turnOff = () => {
    if (!share) return;
    setMessage(null);
    start(async () => {
      const r = await turnOffDealLink(applicationId, share.linkId);
      setMessage(r.ok ? { ok: true, text: "The link is off." } : { ok: false, text: r.error });
      if (r.ok) router.refresh();
    });
  };

  const picks = latest?.addons?.map((id) => latest.addonLabels[id] ?? "An add-on removed later");

  return (
    <Card title="Share with client">
      <div className="flex flex-col gap-3 text-small">
        {!share || !latest ? (
          <p className="text-muted">
            The client gets a page with these documents, where they can pick add-ons, comment and
            accept. Later edits reach them only when you share again.
          </p>
        ) : (
          <>
            <div className="flex items-center gap-2">
              <a
                href={share.url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-w-0 flex-1 items-center gap-1 truncate text-accent underline-offset-2 hover:underline"
              >
                <ExternalLink size={14} aria-hidden className="shrink-0" />
                <span className="truncate">Client page</span>
              </a>
              <CopyButton text={share.url} label="Copy link" />
            </div>
            <p className="text-muted">
              Version {String(latest.n)}, shared {longDate(latest.createdAt)} ·{" "}
              {share.views === 1 ? "1 view" : `${String(share.views)} views`}
            </p>
            <DealLinkExpiry applicationId={applicationId} expiresAt={share.expiresAt} />
            {latest.acceptedAt && latest.acceptedName ? (
              <p className="flex items-start gap-1.5 rounded-input bg-success/10 px-2 py-1.5">
                <CheckCircle2 size={14} className="mt-0.5 shrink-0 text-success" aria-hidden />
                Accepted by {latest.acceptedName} on {longDate(latest.acceptedAt)}
                {picks?.length
                  ? `, with ${picks.join(", ")}`
                  : Object.keys(latest.addonLabels).length
                    ? ", with no add-ons"
                    : ""}
                .
              </p>
            ) : (
              picks !== undefined && (
                <p className="text-muted">
                  Client&apos;s add-ons: {picks.length ? picks.join(", ") : "none"}
                </p>
              )
            )}
            {earlier?.acceptedAt && earlier.acceptedName && !latest.acceptedAt && (
              <p className="text-muted">
                Version {String(earlier.n)} was accepted by {earlier.acceptedName} on{" "}
                {longDate(earlier.acceptedAt)}. Version {String(latest.n)} isn&apos;t accepted yet.
              </p>
            )}
          </>
        )}

        <Button
          variant={share ? "secondary" : "primary"}
          icon={Send}
          disabled={pending || !saved}
          onClick={doShare}
          title={saved ? undefined : "Waiting for your changes to save"}
        >
          {share && latest
            ? `Share changes as version ${String(latest.n + 1)}`
            : "Share with client"}
        </Button>
        {message && (
          <p
            role={message.ok ? "status" : "alert"}
            className={message.ok ? "text-muted" : "text-danger"}
          >
            {message.text} {message.upgrade && <PlansLink />}
          </p>
        )}

        {latest?.hasContract && (
          <DealSigning applicationId={applicationId} send={latest} profileName={profileName} />
        )}
        {agreed && <DealDeposit applicationId={applicationId} send={agreed} />}
        {earlierSigned && (
          <p className="text-caption text-muted">
            Version {String(earlierSigned.n)} was signed by both on{" "}
            {longDate(earlierSigned.completedAt ?? earlierSigned.createdAt)}.{" "}
            <a
              href={`/app/applications/${applicationId}/deal/signed/${earlierSigned.id}/${earlierSigned.pdfStatus === "ready" ? "pdf" : "documents"}`}
              className="text-accent underline underline-offset-2 hover:decoration-2"
            >
              {earlierSigned.pdfStatus === "ready" ? "Signed PDF" : "Signed documents"}
            </a>
          </p>
        )}

        {share && share.comments.length > 0 && (
          <ClientComments
            applicationId={applicationId}
            comments={share.comments}
            state={state}
            onProposal={onProposal}
          />
        )}

        {share && (
          <Button variant="ghost" className="self-start" disabled={pending} onClick={turnOff}>
            Turn off link
          </Button>
        )}
      </div>
    </Card>
  );
}
