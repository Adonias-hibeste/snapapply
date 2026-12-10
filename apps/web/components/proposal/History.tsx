"use client";

import { History as HistoryIcon, RotateCcw } from "lucide-react";
import { useState, useTransition } from "react";
import { Card } from "@applyvue/ui/Card";
import { cx } from "@applyvue/ui/cx";
import type { HistoryEntry } from "@/lib/data/applications";
import { longDate } from "@/lib/format";

function entryLabel(e: HistoryEntry): string {
  if (e.source === "draft") return `From AI draft v${String(e.draftVersion ?? "")}`;
  if (e.source === "ai_edit") return e.label ?? "AI edit";
  if (e.source === "restore") return `Restored version ${String(e.restoredFrom ?? "")}`;
  return "Edited";
}

/**
 * Every version of the proposal, newest first. Restoring puts an old version back as the newest;
 * nothing in the history is changed or removed.
 */
export function History({
  entries,
  onRestore,
}: {
  entries: HistoryEntry[];
  onRestore: (entry: HistoryEntry) => Promise<void>;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (entries.length === 0) return null;

  return (
    <Card title="History" action={<HistoryIcon size={14} className="text-muted" aria-hidden />}>
      <ol className="flex flex-col gap-1">
        {entries.map((e, i) => {
          // The newest entry always holds what the editor last saved.
          const isCurrent = i === 0;
          const expanded = open === e.id;
          return (
            <li key={e.id} className="rounded-input">
              <button
                type="button"
                aria-expanded={expanded}
                onClick={() => {
                  setOpen(expanded ? null : e.id);
                }}
                className={cx(
                  "flex w-full items-center gap-2 rounded-input px-2 py-1.5 text-left text-small transition-colors hover:bg-surface-2",
                  expanded && "bg-surface-2",
                )}
              >
                <span className="flex-1">
                  {entryLabel(e)}
                  {isCurrent && <span className="ml-1.5 text-caption text-accent">Current</span>}
                </span>
                <span className="num text-caption text-muted">{longDate(e.savedAt)}</span>
              </button>
              {expanded && (
                <div className="px-2 pt-1 pb-2">
                  {e.subject && (
                    <p className="mb-1 text-caption text-muted">Subject: {e.subject}</p>
                  )}
                  <p className="line-clamp-6 text-caption whitespace-pre-wrap">{e.text}</p>
                  {!isCurrent && (
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() => {
                        start(() => onRestore(e));
                      }}
                      className="mt-2 inline-flex items-center gap-1 text-caption font-medium text-accent disabled:opacity-50"
                    >
                      <RotateCcw size={12} aria-hidden />
                      Restore this version
                    </button>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </Card>
  );
}
