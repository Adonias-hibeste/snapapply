"use client";

import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { useToast } from "./toast";

// `onCopied` lets the app add feedback of its own, such as a Telegram haptic.
export function CopyButton({
  text,
  label = "Copy",
  onCopied,
}: {
  text: string;
  label?: string;
  onCopied?: () => void;
}) {
  const [done, setDone] = useState(false);
  const toast = useToast();
  return (
    <button
      type="button"
      onClick={() => {
        void navigator.clipboard.writeText(text).then(() => {
          onCopied?.();
          setDone(true);
          toast("Copied to clipboard");
          setTimeout(() => {
            setDone(false);
          }, 1500);
        });
      }}
      className="inline-flex h-8 items-center gap-1.5 rounded-input border border-border bg-surface px-2.5 text-small font-medium text-text transition-colors hover:bg-surface-2"
    >
      {done ? (
        <Check size={14} strokeWidth={2} className="text-success" aria-hidden />
      ) : (
        <Copy size={14} strokeWidth={1.75} aria-hidden />
      )}
      {done ? "Copied" : label}
    </button>
  );
}
