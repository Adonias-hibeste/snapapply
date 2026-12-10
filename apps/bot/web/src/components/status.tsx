import { ChevronDown } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { cx } from "@applyvue/ui/cx";
import { STATUSES, type Status } from "../lib/api";
import { haptic } from "../lib/telegram";

export const STATUS_LABELS: Record<Status, string> = {
  drafted: "Drafted",
  sent: "Sent",
  replied: "Replied",
  interview: "Interview",
  offer: "Offer",
  rejected: "Rejected",
  no_reply: "No reply",
};

// Status colours only carry meaning, and the label always goes with the colour.
const STATUS_TONES: Record<Status, string> = {
  drafted: "text-muted",
  sent: "text-info",
  replied: "text-info",
  interview: "text-accent",
  offer: "text-success",
  rejected: "text-danger",
  no_reply: "text-muted",
};

export function StatusBadge({ status }: { status: Status }) {
  return (
    <span
      className={cx(
        "inline-flex h-6 items-center gap-1.5 whitespace-nowrap rounded-input border border-border px-2 text-caption font-medium",
        STATUS_TONES[status],
      )}
    >
      <span className="size-1.5 rounded-full bg-current" aria-hidden />
      {STATUS_LABELS[status]}
    </span>
  );
}

// A status badge that opens a menu of the other statuses.
export function StatusMenu({
  status,
  onChange,
  disabled,
}: {
  status: Status;
  onChange: (status: Status) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (
        e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node)
      )
        setOpen(false);
    };
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", close);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", close);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        disabled={disabled}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Status: ${STATUS_LABELS[status]}. Change status`}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        className="flex items-center gap-1 rounded-input disabled:opacity-60"
      >
        <StatusBadge status={status} />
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
            className="absolute right-0 z-30 mt-1 w-44 origin-top-right rounded-card border border-border bg-surface p-1 shadow-xl shadow-black/20"
          >
            {STATUSES.filter((s) => s !== status).map((s) => (
              <li key={s}>
                <button
                  type="button"
                  role="menuitem"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setOpen(false);
                    haptic();
                    onChange(s);
                  }}
                  className="flex h-8 w-full items-center rounded-input px-2 text-left text-small hover:bg-surface-2"
                >
                  {STATUS_LABELS[s]}
                </button>
              </li>
            ))}
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  );
}
