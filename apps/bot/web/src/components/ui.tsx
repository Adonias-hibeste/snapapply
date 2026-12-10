import type { LucideIcon } from "lucide-react";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import type { Status } from "../lib/api";

const cx = (...parts: (string | false | undefined)[]) => parts.filter(Boolean).join(" ");

type Variant = "primary" | "secondary" | "ghost";

const VARIANTS: Record<Variant, string> = {
  primary: "bg-accent text-accent-fg hover:brightness-110",
  secondary: "border border-border bg-surface text-text hover:bg-surface-2",
  ghost: "text-muted hover:bg-surface-2 hover:text-text",
};

export function Button({
  variant = "secondary",
  icon: Icon,
  className,
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; icon?: LucideIcon }) {
  return (
    <button
      type="button"
      className={cx(
        "inline-flex h-9 items-center justify-center gap-2 rounded-card px-3 text-body font-medium transition-[background-color,filter] duration-150 disabled:pointer-events-none disabled:opacity-50",
        VARIANTS[variant],
        className,
      )}
      {...props}
    >
      {Icon && <Icon size={16} strokeWidth={1.75} aria-hidden />}
      {children}
    </button>
  );
}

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

export function Skeleton({ className }: { className?: string }) {
  return <div className={cx("animate-pulse rounded-input bg-surface-2", className)} aria-hidden />;
}

export function StateMessage({
  icon: Icon,
  title,
  children,
  action,
  tone = "neutral",
}: {
  icon: LucideIcon;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  tone?: "neutral" | "danger";
}) {
  return (
    <div
      role={tone === "danger" ? "alert" : "status"}
      className="flex flex-col items-center gap-3 rounded-card border border-dashed border-border px-6 py-12 text-center"
    >
      <span
        className={cx(
          "grid size-10 place-items-center rounded-card bg-surface-2",
          tone === "danger" ? "text-danger" : "text-muted",
        )}
      >
        <Icon size={20} strokeWidth={1.75} aria-hidden />
      </span>
      <div className="max-w-sm">
        <h2 className="text-heading font-semibold">{title}</h2>
        {children && <p className="mt-1 text-small text-muted">{children}</p>}
      </div>
      {action}
    </div>
  );
}
