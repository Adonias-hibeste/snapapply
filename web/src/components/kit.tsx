import { Check, ChevronDown, Copy } from "lucide-react";
import { AnimatePresence, motion, type Variants } from "motion/react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { STATUSES, type Status } from "../lib/api";
import { haptic } from "../lib/telegram";
import { STATUS_LABELS, StatusBadge } from "./ui";

export const cx = (...parts: (string | false | null | undefined)[]) =>
  parts.filter(Boolean).join(" ");

export function Card({
  title,
  action,
  children,
  className,
}: {
  title?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cx("rounded-card border border-border bg-surface", className)}>
      {title && (
        <header className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
          <h2 className="text-small font-semibold">{title}</h2>
          {action}
        </header>
      )}
      <div className="p-4">{children}</div>
    </section>
  );
}

// Fit score as a ring. The number carries the meaning, the ring only reinforces it.
export function FitRing({ score, size = 44 }: { score: number; size?: number }) {
  const stroke = size > 40 ? 4 : 3;
  const r = (size - stroke) / 2;
  const length = 2 * Math.PI * r;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="var(--surface-2)"
          strokeWidth={stroke}
        />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="var(--accent)"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={length}
          initial={{ strokeDashoffset: length }}
          animate={{ strokeDashoffset: length * (1 - score / 100) }}
          transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
        />
      </svg>
      <span
        className={cx(
          "num absolute inset-0 grid place-items-center font-semibold",
          size > 40 ? "text-small" : "text-caption",
        )}
        aria-label={`Fit ${String(score)} out of 100`}
      >
        {score}
      </span>
    </div>
  );
}

export function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  const toast = useToast();
  return (
    <button
      type="button"
      onClick={() => {
        void navigator.clipboard.writeText(text).then(() => {
          haptic();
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

const ToastContext = createContext<(message: string) => void>(() => undefined);
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<{ id: number; message: string }[]>([]);
  const next = useRef(0);
  const show = useCallback((message: string) => {
    const id = next.current++;
    setToasts((list) => [...list.slice(-2), { id, message }]);
    setTimeout(() => {
      setToasts((list) => list.filter((t) => t.id !== id));
    }, 2600);
  }, []);
  return (
    <ToastContext.Provider value={show}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-[calc(80px+env(safe-area-inset-bottom))] z-50 flex flex-col items-center gap-2 px-4 lg:bottom-6"
      >
        <AnimatePresence>
          {toasts.map((t) => (
            <motion.div
              key={t.id}
              layout
              initial={{ opacity: 0, y: 12, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 6, scale: 0.98 }}
              transition={{ type: "spring", stiffness: 500, damping: 34 }}
              className="flex items-center gap-2 rounded-card border border-border bg-surface px-3.5 py-2 text-small font-medium shadow-xl shadow-black/25"
            >
              <Check size={14} strokeWidth={2} className="text-success" aria-hidden />
              {t.message}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}

// Fades and lifts content in when a screen loads, one item after another.
export const rise: Variants = {
  hidden: { opacity: 0, y: 8 },
  show: (i: number = 0) => ({
    opacity: 1,
    y: 0,
    transition: {
      delay: Math.min(i, 10) * 0.035,
      duration: 0.35,
      ease: [0.22, 1, 0.36, 1] as const,
    },
  }),
};
