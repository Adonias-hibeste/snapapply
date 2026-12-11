"use client";

import { Trash2 } from "lucide-react";
import { useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { newBlockId } from "@applyvue/core/documents";
import type { CheckResult } from "@applyvue/core/deal/checker";
import type { Deal } from "@applyvue/core/deal/deal";
import { longDay } from "@applyvue/core/deal/document";
import {
  addMilestone,
  removeMilestone,
  resizeMilestone,
  updateMilestone,
} from "@applyvue/core/deal/edits";
import { addDays, daysBetween, schedule, shiftMilestone } from "@applyvue/core/deal/timeline";
import { Card } from "@applyvue/ui/Card";
import { cx } from "@applyvue/ui/cx";
import { AddButton } from "./PricesEditor";
import { NumberCell, cell } from "./cells";

type Drag = { id: string; mode: "move" | "resize"; startX: number; dayPx: number; days: number };

/** How close to a bar's right end a press must be to change its length. */
const RESIZE_PX = 12;
const parseDays = (t: string) => (/^\d{1,4}$/.test(t.trim()) ? Number(t) : null);
const showDays = (n: number) => String(n);

/** A change of some days to one milestone: moving it (and so what follows) or its length. */
function changed(deal: Deal, id: string, mode: Drag["mode"], days: number): Deal {
  if (mode === "move") return { ...deal, milestones: shiftMilestone(deal.milestones, id, days) };
  const m = deal.milestones.find((x) => x.id === id);
  return m ? resizeMilestone(deal, id, m.durationDays + days) : deal;
}

/**
 * Milestones as bars on a calendar. Drag a bar to move it, drag its right end to change its
 * length; keys do the same (arrows move by a day, Shift with arrows changes the length).
 * Everything after a milestone moves with it, because dates are worked out, never stored.
 */
export function TimelineEditor({
  deal,
  result,
  apply,
}: {
  deal: Deal;
  result: CheckResult;
  apply: (change: (d: Deal) => Deal) => void;
}) {
  const track = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);

  // While dragging, show the dates as they would be.
  const shown = useMemo(
    () => (drag ? changed(deal, drag.id, drag.mode, drag.days) : deal),
    [deal, drag],
  );
  const dates = useMemo(
    () => (drag ? schedule(shown).dates : result.dates),
    [drag, shown, result.dates],
  );
  const last = [...dates.values()].reduce(
    (max, d) => (d.reviewEnd > max ? d.reviewEnd : max),
    deal.startDate,
  );
  const until = deal.deadline && deal.deadline > last ? deal.deadline : last;
  const total = Math.max(daysBetween(deal.startDate, until) + 4, 14);
  const at = (iso: string) => `${String((daysBetween(deal.startDate, iso) / total) * 100)}%`;
  const span = (from: string, to: string) =>
    `${String(((daysBetween(from, to) + 1) / total) * 100)}%`;
  const weeks = Array.from({ length: Math.ceil(total / 7) }, (_, i) =>
    addDays(deal.startDate, i * 7),
  );
  // A week label only where it fits before the right edge.
  const labelled = weeks.filter((w) => daysBetween(deal.startDate, w) <= total - 6);

  // One handler for the whole bar: a press near its right end changes the length, anywhere
  // else moves it.
  const begin = (e: PointerEvent<HTMLElement>, id: string) => {
    if (!track.current || e.button !== 0) return;
    e.preventDefault();
    const bar = e.currentTarget.getBoundingClientRect();
    const mode: Drag["mode"] = e.clientX >= bar.right - RESIZE_PX ? "resize" : "move";
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({
      id,
      mode,
      startX: e.clientX,
      dayPx: track.current.getBoundingClientRect().width / total,
      days: 0,
    });
  };
  const move = (e: PointerEvent) => {
    if (!drag) return;
    const days = Math.round((e.clientX - drag.startX) / drag.dayPx);
    if (days !== drag.days) setDrag({ ...drag, days });
  };
  const end = () => {
    if (!drag) return;
    const { id, mode, days } = drag;
    setDrag(null);
    if (days !== 0) apply((d) => changed(d, id, mode, days));
  };
  const keys = (e: KeyboardEvent, id: string) => {
    const by = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!by) return;
    e.preventDefault();
    apply((d) => changed(d, id, e.shiftKey ? "resize" : "move", by));
  };

  return (
    <Card title="Milestones and dates">
      <div className="flex flex-col gap-4">
        <div className="overflow-x-auto">
          <div className="min-w-[560px]">
            <div className="relative ml-36 h-5 overflow-hidden text-caption text-muted" aria-hidden>
              {labelled.map((w) => (
                <span key={w} className="absolute whitespace-nowrap" style={{ left: at(w) }}>
                  {longDay(w).replace(/ \d{4}$/, "")}
                </span>
              ))}
            </div>
            <div className="flex">
              <ul className="w-36 shrink-0">
                {shown.milestones.map((m) => (
                  <li key={m.id} className="flex h-10 items-center truncate pr-2 text-small">
                    {m.title || "Milestone"}
                  </li>
                ))}
              </ul>
              <div
                ref={track}
                className="relative flex-1 touch-none select-none"
                onPointerMove={move}
                onPointerUp={end}
                onPointerCancel={() => {
                  setDrag(null);
                }}
              >
                {weeks.map((w) => (
                  <span
                    key={w}
                    aria-hidden
                    className="absolute inset-y-0 w-px bg-border"
                    style={{ left: at(w) }}
                  />
                ))}
                {deal.deadline && (
                  <span
                    title={`Deadline ${longDay(deal.deadline)}`}
                    className="absolute inset-y-0 w-0 border-l-2 border-dashed border-danger"
                    style={{ left: at(addDays(deal.deadline, 1)) }}
                  />
                )}
                {shown.milestones.map((m) => {
                  const d = dates.get(m.id);
                  if (!d) {
                    return (
                      <div key={m.id} className="flex h-10 items-center text-caption text-danger">
                        No dates: check what it waits on
                      </div>
                    );
                  }
                  const active = drag?.id === m.id;
                  return (
                    <div key={m.id} className="relative h-10">
                      <div
                        role="button"
                        tabIndex={0}
                        aria-label={`${m.title || "Milestone"}: ${longDay(d.start)} to ${longDay(d.end)}. Arrow keys move it by a day; Shift and arrow keys change its length.`}
                        onPointerDown={(e) => {
                          begin(e, m.id);
                        }}
                        onKeyDown={(e) => {
                          keys(e, m.id);
                        }}
                        className={cx(
                          "absolute top-2 flex h-6 cursor-grab items-center rounded-input bg-accent px-2 text-caption text-accent-fg outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2",
                          active && "cursor-grabbing opacity-90 shadow-md",
                        )}
                        style={{ left: at(d.start), width: span(d.start, d.end) }}
                      >
                        <span className="truncate">{m.durationDays}d</span>
                        <span
                          aria-hidden
                          className="absolute inset-y-0 right-0 w-2.5 cursor-ew-resize rounded-r-input bg-black/15"
                        />
                      </div>
                      {m.reviewDays > 0 && (
                        <div
                          aria-hidden
                          title={`Review until ${longDay(d.reviewEnd)}`}
                          className="absolute top-3 h-4 rounded-r-input bg-accent/20"
                          style={{
                            left: at(addDays(d.end, 1)),
                            width: span(addDays(d.end, 1), d.reviewEnd),
                          }}
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
          <p className="mt-2 text-caption text-muted">
            Drag a bar to move it, or its right end to change its length. The light part is the
            client&apos;s review.
          </p>
        </div>

        <table className="w-full text-small">
          <thead>
            <tr className="text-left text-caption text-muted">
              <th className="px-2 py-1 font-medium">Milestone</th>
              <th className="w-20 px-2 py-1 text-right font-medium">Days</th>
              <th className="w-20 px-2 py-1 text-right font-medium">Review</th>
              <th className="w-40 px-2 py-1 font-medium">Starts after</th>
              <th className="w-10" />
            </tr>
          </thead>
          <tbody>
            {deal.milestones.map((m) => (
              <tr key={m.id} className="border-t border-border">
                <td className="py-1">
                  <input
                    aria-label="Milestone name"
                    value={m.title}
                    maxLength={200}
                    onChange={(e) => {
                      apply((d) => updateMilestone(d, m.id, { title: e.target.value }));
                    }}
                    className={cell}
                  />
                </td>
                <td>
                  <NumberCell
                    label={`Days for ${m.title}`}
                    value={m.durationDays}
                    show={showDays}
                    parse={(t) => {
                      const n = parseDays(t);
                      return n !== null && n >= 1 ? n : null;
                    }}
                    onChange={(n) => {
                      apply((d) => resizeMilestone(d, m.id, n));
                    }}
                  />
                </td>
                <td>
                  <NumberCell
                    label={`Review days for ${m.title}`}
                    value={m.reviewDays}
                    show={showDays}
                    parse={(t) => {
                      const n = parseDays(t);
                      return n !== null && n <= 365 ? n : null;
                    }}
                    onChange={(n) => {
                      apply((d) => updateMilestone(d, m.id, { reviewDays: n }));
                    }}
                  />
                </td>
                <td className="px-1">
                  <select
                    aria-label={`What ${m.title} starts after`}
                    value={m.dependsOn[0] ?? ""}
                    onChange={(e) => {
                      const v = e.target.value;
                      apply((d) => updateMilestone(d, m.id, { dependsOn: v ? [v] : [] }));
                    }}
                    className="h-8 w-full rounded-input border border-border bg-surface px-1.5 text-caption"
                  >
                    <option value="">The project start</option>
                    {deal.milestones
                      .filter((o) => o.id !== m.id)
                      .map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.title || "Milestone"}
                        </option>
                      ))}
                  </select>
                </td>
                <td>
                  <button
                    type="button"
                    aria-label={`Remove ${m.title}`}
                    onClick={() => {
                      apply((d) => removeMilestone(d, m.id));
                    }}
                    className="grid size-7 place-items-center rounded-input text-muted hover:bg-surface-2 hover:text-danger"
                  >
                    <Trash2 size={14} aria-hidden />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div>
          <AddButton
            label="Add milestone"
            onClick={() => {
              apply((d) => addMilestone(d, newBlockId));
            }}
          />
        </div>
      </div>
    </Card>
  );
}
