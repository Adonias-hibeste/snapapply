"use client";

import { Check, MessageSquarePlus, Plus, SkipForward } from "lucide-react";
import { useState, useTransition } from "react";
import { Button } from "@applyvue/ui/Button";
import { Card } from "@applyvue/ui/Card";
import { cx } from "@applyvue/ui/cx";
import { useToast } from "@applyvue/ui/toast";
import type { ActionResult } from "@/lib/app/actions";
import {
  addFollowup,
  markFollowupSent,
  moveFollowup,
  requestFollowupDraft,
  skipFollowup,
} from "@/lib/app/followups";
import type { AppDetail } from "@/lib/data/applications";
import { relativeDay, shortDate } from "@/lib/format";

const OPEN = new Set(["scheduled", "snoozed", "prompted"]);
const DONE_LABEL: Record<string, string> = { sent: "Sent", cancelled: "Skipped" };

/** A date input's value, in the browser's own time zone. */
function dayValue(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${String(d.getFullYear())}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
/** A picked day, at 9:00 local time: reminders go out from 9:00. */
const atNine = (day: string) => new Date(`${day}T09:00`).toISOString();

/**
 * The application's reminder schedule: move a date, mark a follow-up sent, skip one, add one,
 * or ask for a follow-up draft on the message that was sent.
 */
export function FollowupsCard({
  app,
}: {
  app: Pick<AppDetail, "id" | "stage" | "followups" | "drafts" | "draftStatus">;
}) {
  const toast = useToast();
  const [busy, start] = useTransition();
  const [adding, setAdding] = useState("");
  const waiting = app.stage === "sent" || app.stage === "viewed";
  if (!waiting && app.followups.length === 0) return null;

  const run = (action: () => Promise<ActionResult>, done: string, undo?: () => void) => {
    start(async () => {
      const result = await action();
      if (!result.ok) undo?.();
      toast(result.ok ? done : result.error);
    });
  };
  const open = app.followups.filter((f) => OPEN.has(f.status));
  const last = open.at(-1);
  const minAdd = dayValue(
    new Date(Math.max(Date.now(), last ? Date.parse(last.dueAt) : 0) + 86_400_000).toISOString(),
  );
  const writing = app.draftStatus === "pending" || app.draftStatus === "drafting";
  const hasMessage = app.drafts.some((d) => d.kind !== "followup");

  return (
    <Card title="Follow-ups">
      <ol className="flex flex-col gap-2">
        {app.followups.map((f) => {
          const isOpen = OPEN.has(f.status) && waiting;
          return (
            <li
              key={f.id}
              className={cx("flex items-center gap-2 text-small", !isOpen && "text-muted")}
            >
              <span className="w-6 shrink-0 num text-caption text-muted">{f.sequence}</span>
              {isOpen ? (
                <label className="min-w-0 flex-1">
                  <span className="sr-only">Follow-up {f.sequence} date</span>
                  <input
                    type="date"
                    defaultValue={dayValue(f.dueAt)}
                    min={dayValue(new Date(Date.now() + 86_400_000).toISOString())}
                    disabled={busy}
                    onChange={(e) => {
                      const box = e.target;
                      const day = box.value;
                      // A refused date goes back to the saved one.
                      if (day)
                        run(
                          () => moveFollowup(f.id, app.id, atNine(day)),
                          "Reminder moved",
                          () => {
                            box.value = dayValue(f.dueAt);
                          },
                        );
                    }}
                    className="h-8 w-full rounded-input border border-border bg-surface px-2 text-small"
                  />
                </label>
              ) : (
                <span className="flex-1">
                  {shortDate(f.dueAt)} · {DONE_LABEL[f.status] ?? "Closed"}
                </span>
              )}
              {isOpen && (
                <>
                  <span className="hidden text-caption text-muted xl:inline">
                    {relativeDay(f.dueAt)}
                  </span>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      run(() => markFollowupSent(f.id, app.id), "Marked as sent");
                    }}
                    aria-label={`Mark follow-up ${String(f.sequence)} sent`}
                    title="I sent it"
                    className="grid size-8 place-items-center rounded-input text-muted hover:bg-surface-2 hover:text-success"
                  >
                    <Check size={15} aria-hidden />
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      run(() => skipFollowup(f.id, app.id), "Reminder skipped");
                    }}
                    aria-label={`Skip follow-up ${String(f.sequence)}`}
                    title="Skip"
                    className="grid size-8 place-items-center rounded-input text-muted hover:bg-surface-2 hover:text-text"
                  >
                    <SkipForward size={15} aria-hidden />
                  </button>
                </>
              )}
            </li>
          );
        })}
      </ol>
      {waiting && (
        <div className="mt-3 flex flex-col gap-2 border-t border-border pt-3">
          <form
            className="flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!adding) return;
              const day = adding;
              run(async () => {
                const result = await addFollowup(app.id, atNine(day));
                if (result.ok) setAdding("");
                return result;
              }, "Reminder added");
            }}
          >
            <label className="min-w-0 flex-1">
              <span className="sr-only">New reminder date</span>
              <input
                type="date"
                value={adding}
                min={minAdd}
                onChange={(e) => {
                  setAdding(e.target.value);
                }}
                className="h-8 w-full rounded-input border border-border bg-surface px-2 text-small"
              />
            </label>
            <Button type="submit" variant="ghost" icon={Plus} disabled={busy || !adding}>
              Add
            </Button>
          </form>
          {hasMessage && (
            <Button
              icon={MessageSquarePlus}
              disabled={busy || writing}
              onClick={() => {
                run(() => requestFollowupDraft(app.id), "Writing a follow-up");
              }}
            >
              {writing ? "Writing…" : "Draft a follow-up"}
            </Button>
          )}
        </div>
      )}
    </Card>
  );
}
