"use client";

import { ChevronDown } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { cx } from "@applyvue/ui/cx";
import {
  LOST_REASONS,
  STAGE_LABELS,
  STAGE_TONES,
  STAGES,
  lostReasonLabel,
  type LostReason,
  type Stage,
} from "@/lib/stages";

export function StageBadge({ stage, lostReason }: { stage: Stage; lostReason?: string | null }) {
  return (
    <span
      className={cx(
        "inline-flex h-6 items-center gap-1.5 rounded-input border border-border px-2 text-caption font-medium whitespace-nowrap",
        STAGE_TONES[stage],
      )}
    >
      <span className="size-1.5 rounded-full bg-current" aria-hidden />
      {stage === "lost" && lostReason ? lostReasonLabel(lostReason) : STAGE_LABELS[stage]}
    </span>
  );
}

// A stage badge that opens a menu of the other stages. "Lost" asks how it ended first.
export function StageMenu({
  stage,
  lostReason,
  onChange,
  disabled,
  align = "right",
}: {
  stage: Stage;
  lostReason?: string | null;
  onChange: (stage: Stage, lostReason?: LostReason) => void;
  disabled?: boolean;
  /** Which edge the menu lines up with; "left" where the button sits at a left edge. */
  align?: "left" | "right";
}) {
  const [open, setOpen] = useState(false);
  const [askReason, setAskReason] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (
        e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node)
      ) {
        setOpen(false);
        setAskReason(false);
      }
    };
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", close);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", close);
    };
  }, [open]);

  const pick = (next: Stage, reason?: LostReason) => {
    setOpen(false);
    setAskReason(false);
    onChange(next, reason);
  };

  return (
    <div ref={ref} className="relative" data-stage-menu>
      <button
        type="button"
        disabled={disabled}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Stage: ${STAGE_LABELS[stage]}. Change stage`}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        className="flex items-center gap-1 rounded-input disabled:opacity-60"
      >
        <StageBadge stage={stage} lostReason={lostReason ?? null} />
        <ChevronDown size={14} className="text-muted" aria-hidden />
      </button>
      <AnimatePresence>
        {open && (
          <motion.ul
            role="menu"
            initial={{ opacity: 0, y: -4, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.98 }}
            transition={{ duration: 0.12 }}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
            className={`absolute z-30 mt-1 w-48 rounded-card ${align === "left" ? "left-0 origin-top-left" : "right-0 origin-top-right"} border border-border bg-surface p-1 shadow-xl shadow-black/20`}
          >
            {askReason ? (
              <>
                <li className="px-2 pt-1 pb-1.5 text-caption text-muted">How did it end?</li>
                {(Object.keys(LOST_REASONS) as LostReason[]).map((r) => (
                  <li key={r}>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        pick("lost", r);
                      }}
                      className="flex h-8 w-full items-center rounded-input px-2 text-left text-small hover:bg-surface-2"
                    >
                      {LOST_REASONS[r]}
                    </button>
                  </li>
                ))}
              </>
            ) : (
              STAGES.filter((s) => s !== stage || s === "lost").map((s) => (
                <li key={s}>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      if (s === "lost") setAskReason(true);
                      else pick(s);
                    }}
                    className="flex h-8 w-full items-center rounded-input px-2 text-left text-small hover:bg-surface-2"
                  >
                    {STAGE_LABELS[s]}
                    {s === "lost" && <span className="ml-auto text-caption text-muted">…</span>}
                  </button>
                </li>
              ))
            )}
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  );
}
