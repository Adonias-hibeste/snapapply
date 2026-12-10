import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cx } from "./cx";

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
