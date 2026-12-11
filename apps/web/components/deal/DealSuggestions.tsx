"use client";

import { Lightbulb, X } from "lucide-react";
import { Card } from "@applyvue/ui/Card";
import type { Suggestion } from "@applyvue/core/deal/suggest";

/**
 * Tips on the deal worked out by code (no AI, no cost). A fix to prices, payments or dates
 * applies at once with Undo; a contract fix opens in the review first. Dismissed tips stay gone.
 */
export function DealSuggestions({
  items,
  onFix,
  onDismiss,
}: {
  items: Suggestion[];
  onFix: (s: Suggestion) => void;
  onDismiss: (s: Suggestion) => void;
}) {
  if (!items.length) return null;
  return (
    <Card title="Suggestions">
      <ul className="flex flex-col gap-3">
        {items.map((s) => (
          <li key={s.id} className="flex gap-2">
            <Lightbulb size={16} className="mt-0.5 shrink-0 text-accent" aria-hidden />
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <div className="flex items-start justify-between gap-2">
                <span className="text-small font-medium">{s.title}</span>
                <button
                  type="button"
                  aria-label={`Dismiss "${s.title}"`}
                  onClick={() => {
                    onDismiss(s);
                  }}
                  className="rounded-input p-0.5 text-muted hover:bg-surface-2 hover:text-text"
                >
                  <X size={14} aria-hidden />
                </button>
              </div>
              <span className="text-caption text-muted">{s.detail}</span>
              <button
                type="button"
                onClick={() => {
                  onFix(s);
                }}
                className="w-fit text-small font-medium text-accent hover:underline"
              >
                {s.fix}
                {s.review ? " (review first)" : ""}
              </button>
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}
