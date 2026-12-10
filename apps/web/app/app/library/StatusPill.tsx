import { cx } from "@applyvue/ui/cx";

export function StatusPill({ status }: { status: "draft" | "ready" }) {
  return (
    <span
      className={cx(
        "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2 py-0.5 text-caption font-medium",
        status === "ready" ? "border-success/40 text-success" : "border-border text-muted",
      )}
    >
      <span
        aria-hidden
        className={cx("size-1.5 rounded-full", status === "ready" ? "bg-success" : "bg-muted")}
      />
      {status === "ready" ? "Ready" : "Draft"}
    </span>
  );
}
