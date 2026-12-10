import { ChevronRight } from "lucide-react";
import Link from "next/link";

interface Capture {
  id: string;
  title: string;
  company: string | null;
  status: "pending" | "reading" | "done" | "failed";
}

const STATUS: Record<Capture["status"], { label: string; tone: string }> = {
  pending: { label: "Reading", tone: "text-muted" },
  reading: { label: "Reading", tone: "text-muted" },
  done: { label: "Ready to check", tone: "text-accent" },
  failed: { label: "Couldn't read", tone: "text-danger" },
};

/** Jobs captured on the web that are not in the tracker yet. */
export function Captures({ items }: { items: Capture[] }) {
  if (items.length === 0) return null;
  return (
    <section aria-label="New jobs to check" className="flex flex-col gap-1.5">
      {items.map((c) => (
        <Link
          key={c.id}
          href={`/app/jobs/${c.id}`}
          className="flex items-center gap-3 rounded-card border border-border bg-surface px-3 py-2 text-small hover:bg-surface-2"
        >
          <span className="min-w-0 flex-1 truncate">
            {c.status === "done" ? c.title : "New job"}
            {c.status === "done" && c.company ? (
              <span className="text-muted"> · {c.company}</span>
            ) : null}
          </span>
          <span className={`text-caption ${STATUS[c.status].tone}`}>{STATUS[c.status].label}</span>
          <ChevronRight size={16} strokeWidth={1.75} className="text-muted" aria-hidden />
        </Link>
      ))}
    </section>
  );
}
