"use client";

import { Check, CircleAlert, Copy } from "lucide-react";
import { useState } from "react";
import type { SendText } from "@applyvue/core/send";
import { useToast } from "@applyvue/ui/toast";
import { cx } from "@applyvue/ui/cx";
import { channelLabel } from "@/lib/stages";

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
}: {
  send: SendText;
  channel: string;
  subject: string | null;
}) {
  const toast = useToast();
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
      </div>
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
