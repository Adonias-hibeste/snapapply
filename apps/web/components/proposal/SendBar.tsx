"use client";

import { Check, CircleAlert, Copy, LoaderCircle, Send, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { SendText } from "@applyvue/core/send";
import { useToast } from "@applyvue/ui/toast";
import { cx } from "@applyvue/ui/cx";
import { channelLabel } from "@/lib/stages";
import { previewProposalEmail, sendProposalEmail, type EmailPreview } from "@/lib/send/actions";

/** Puts text on the clipboard; for email also as HTML, so bold and lists survive the paste. */
async function copy(text: string, html: string | null) {
  if (html && typeof ClipboardItem !== "undefined") {
    await navigator.clipboard.write([
      new ClipboardItem({
        "text/plain": new Blob([text], { type: "text/plain" }),
        "text/html": new Blob([html], { type: "text/html" }),
      }),
    ]);
  } else {
    await navigator.clipboard.writeText(text);
  }
}

/**
 * Under the proposal: what is still in the way, the length against the channel's limit, and
 * copy buttons shaped for where it goes. Nothing goes out while a blocker is listed.
 */
export function SendBar({
  send,
  channel,
  subject,
  documentId,
  flush,
}: {
  send: SendText;
  channel: string;
  subject: string | null;
  documentId: string;
  /** Saves anything unsaved; resolves to the saved version, or null if it can't. */
  flush: () => Promise<number | null>;
}) {
  const toast = useToast();
  const router = useRouter();
  const [pending, start] = useTransition();
  // The saved version and what it would send, shown for the user to confirm.
  const [confirm, setConfirm] = useState<{ version: number; preview: EmailPreview } | null>(null);

  const review = () => {
    start(async () => {
      const version = await flush();
      if (version === null) {
        toast("Save your changes first, then try again.");
        return;
      }
      const result = await previewProposalEmail(documentId, version);
      if (result.ok) setConfirm({ version, preview: result.preview });
      else toast(result.error);
    });
  };
  const sendNow = () => {
    if (!confirm) return;
    start(async () => {
      const result = await sendProposalEmail(documentId, confirm.version);
      if (result.ok) {
        setConfirm(null);
        toast(`Sent to ${result.to}. Replies go to your inbox.`);
        router.refresh();
      } else {
        setConfirm(null);
        toast(result.error);
      }
    });
  };
  const [copied, setCopied] = useState<"body" | "subject" | null>(null);
  const blocked = send.blockers.length > 0;
  const email = channel === "email";

  const run = (what: "body" | "subject") => {
    const text = what === "subject" ? (subject ?? "").trim() : send.text;
    void copy(text, what === "body" && email ? send.html : null).then(
      () => {
        setCopied(what);
        toast(
          what === "subject"
            ? "Subject copied"
            : `Copied for ${channelLabel(channel)}. Paste it there, then mark it as sent.`,
        );
        setTimeout(() => {
          setCopied(null);
        }, 1500);
      },
      () => {
        toast("Your browser blocked the clipboard. Select the text and copy it instead.");
      },
    );
  };

  return (
    <div className="mt-5 flex flex-col gap-2 border-t border-border pt-4">
      {send.blockers.map((b) => (
        <p key={b} role="alert" className="flex items-start gap-2 text-small text-warning">
          <CircleAlert size={14} className="mt-0.5 shrink-0" aria-hidden />
          {b}
        </p>
      ))}
      <div className="flex flex-wrap items-center gap-2">
        <span
          className={cx(
            "num mr-auto text-caption",
            send.limit !== null && send.chars > send.limit ? "text-warning" : "text-muted",
          )}
        >
          {send.text.trim() ? send.text.trim().split(/\s+/).length : 0} words · {send.chars}
          {send.limit !== null ? ` of ${String(send.limit)}` : ""} characters
        </span>
        {email && (
          <SendButton
            disabled={blocked}
            done={copied === "subject"}
            onClick={() => {
              run("subject");
            }}
          >
            Copy subject
          </SendButton>
        )}
        <SendButton
          primary
          disabled={blocked}
          done={copied === "body"}
          onClick={() => {
            run("body");
          }}
        >
          {email ? "Copy email" : `Copy for ${channelLabel(channel)}`}
        </SendButton>
        {email && (
          <button
            type="button"
            disabled={blocked || pending || confirm !== null}
            onClick={review}
            className="inline-flex h-9 items-center gap-1.5 rounded-input border border-border bg-surface px-3 text-small font-medium hover:bg-surface-2 disabled:pointer-events-none disabled:opacity-50"
          >
            {pending && !confirm ? (
              <LoaderCircle size={14} className="animate-spin" aria-hidden />
            ) : (
              <Send size={14} aria-hidden />
            )}
            Send email…
          </button>
        )}
      </div>
      {confirm && (
        <div
          role="dialog"
          aria-label="Check the email before sending"
          className="mt-2 rounded-card border border-accent/40 bg-surface-2/40"
        >
          <dl className="grid grid-cols-[64px_1fr] gap-x-3 gap-y-1 border-b border-border px-4 py-3 text-small">
            <dt className="text-muted">To</dt>
            <dd className="font-medium break-all">{confirm.preview.to}</dd>
            <dt className="text-muted">From</dt>
            <dd>{confirm.preview.fromName || "You"} via Applyvue</dd>
            <dt className="text-muted">Replies</dt>
            <dd className="break-all">{confirm.preview.replyTo}</dd>
            <dt className="text-muted">Subject</dt>
            <dd className="font-medium">{confirm.preview.subject}</dd>
          </dl>
          <div
            className="max-h-72 overflow-y-auto px-4 py-3 text-body [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:mb-3 [&_ul]:list-disc [&_ul]:pl-5"
            // Built by docToHtml from the saved document, with every text escaped.
            dangerouslySetInnerHTML={{ __html: confirm.preview.html }}
          />
          <div className="flex flex-wrap items-center gap-2 border-t border-border px-4 py-3">
            <p className="mr-auto text-caption text-muted">
              This goes out now, from Applyvue, with replies to you.
            </p>
            <button
              type="button"
              onClick={() => {
                setConfirm(null);
              }}
              className="inline-flex h-9 items-center gap-1 rounded-input px-3 text-small text-muted hover:bg-surface-2 hover:text-text"
            >
              <X size={14} aria-hidden /> Cancel
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={sendNow}
              className="inline-flex h-9 items-center gap-1.5 rounded-input bg-accent px-3 text-small font-medium text-accent-fg hover:brightness-110 disabled:opacity-50"
            >
              {pending ? (
                <LoaderCircle size={14} className="animate-spin" aria-hidden />
              ) : (
                <Send size={14} aria-hidden />
              )}
              Send now
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function SendButton({
  children,
  primary,
  disabled,
  done,
  onClick,
}: {
  children: React.ReactNode;
  primary?: boolean;
  disabled: boolean;
  done: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={cx(
        "inline-flex h-9 items-center gap-1.5 rounded-input px-3 text-small font-medium transition-[background-color,filter] disabled:pointer-events-none disabled:opacity-50",
        primary
          ? "bg-accent text-accent-fg hover:brightness-110"
          : "border border-border bg-surface hover:bg-surface-2",
      )}
    >
      {done ? (
        <Check size={14} className={primary ? "" : "text-success"} aria-hidden />
      ) : (
        <Copy size={14} aria-hidden />
      )}
      {done ? "Copied" : children}
    </button>
  );
}
