"use client";

import { useState, useTransition } from "react";
import { Button } from "@applyvue/ui/Button";
import { createTelegramLink, unlinkTelegram } from "@/lib/account/actions";

export function TelegramConnect({ linked }: { linked: boolean }) {
  const [link, setLink] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  if (linked) {
    return (
      <div className="flex flex-wrap items-center gap-3">
        <p className="flex-1 text-small text-muted">
          Connected. This chat is linked to your account; drafting from Telegram comes with the next
          update.
        </p>
        <form action={unlinkTelegram}>
          <button
            type="submit"
            className="h-9 rounded-card border border-border px-3 text-small text-danger hover:bg-surface-2"
          >
            Disconnect
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <p className="text-small text-muted">
        Open the bot from this link and press Start. The link works once and expires in 10 minutes.
      </p>
      {link ? (
        <div className="flex flex-wrap items-center gap-3">
          <a
            href={link}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-9 items-center rounded-card bg-accent px-3 text-small font-medium text-accent-fg hover:opacity-90"
          >
            Open Telegram
          </a>
          <span className="text-caption text-muted">Refresh this page after you press Start.</span>
        </div>
      ) : (
        <Button
          disabled={pending}
          onClick={() => {
            start(async () => {
              const result = await createTelegramLink();
              if ("error" in result) setError(result.error);
              else setLink(result.url);
            });
          }}
        >
          Connect Telegram
        </Button>
      )}
      {error && (
        <p role="alert" className="text-small text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
