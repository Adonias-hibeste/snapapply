"use client";

import { useEffect, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  FileText,
  Globe,
  Loader2,
  MessageCircle,
  PencilLine,
  RotateCw,
  Trash2,
} from "lucide-react";
import { Button } from "@applyvue/ui/Button";
import { deleteSource, readAgain } from "@/lib/library/sourceActions";

export interface SourceView {
  id: string;
  kind: "cv" | "website" | "text" | "telegram";
  label: string;
  url: string | null;
  status: "pending" | "reading" | "done" | "failed";
  error: string | null;
  readAt: string | null;
  open: number;
}

const ICONS = { cv: FileText, website: Globe, text: PencilLine, telegram: MessageCircle };
const KINDS = { cv: "CV", website: "Website", text: "Note", telegram: "From Telegram" };
const when = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" });

function Status({ source }: { source: SourceView }) {
  if (source.status === "pending" || source.status === "reading") {
    return (
      <span className="flex items-center gap-1.5 text-small text-muted" role="status">
        <Loader2 size={14} className="animate-spin" aria-hidden />
        {source.status === "pending" ? "Waiting to be read" : "Reading…"}
      </span>
    );
  }
  if (source.status === "failed") {
    return <span className="text-small text-danger">{source.error ?? "Couldn't read it."}</span>;
  }
  const read = source.readAt ? `Read ${when.format(new Date(source.readAt))}` : "Read";
  return (
    <span className="text-small text-muted">
      {source.error ? `${read}. ${source.error}` : read}
      {source.open > 0 && <span className="text-accent"> · {source.open} to review</span>}
    </span>
  );
}

function Row({ source }: { source: SourceView }) {
  const [pending, start] = useTransition();
  const Icon = ICONS[source.kind];
  const busy = source.status === "pending" || source.status === "reading";
  return (
    <li className={`flex items-center gap-3 py-3 ${pending ? "opacity-50" : ""}`}>
      <span className="grid size-8 shrink-0 place-items-center rounded-card bg-surface-2 text-muted">
        <Icon size={16} strokeWidth={1.75} aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">
          {source.label}
          <span className="ml-2 text-caption font-normal text-muted">{KINDS[source.kind]}</span>
        </p>
        <Status source={source} />
      </div>
      {!busy && source.kind !== "text" && source.kind !== "telegram" && (
        <Button
          variant="ghost"
          icon={RotateCw}
          disabled={pending}
          title="Read it again and suggest only what is new"
          onClick={() => {
            start(() => readAgain(source.id));
          }}
        >
          <span className="hidden sm:inline">Check again</span>
        </Button>
      )}
      <Button
        variant="ghost"
        icon={Trash2}
        aria-label={`Delete ${source.label}`}
        disabled={pending}
        className="size-9 px-0"
        onClick={() => {
          if (
            confirm(
              "Delete this source? Its open suggestions go too. Facts and projects you accepted stay.",
            )
          ) {
            start(() => deleteSource(source.id));
          }
        }}
      />
    </li>
  );
}

export function SourceList({ sources }: { sources: SourceView[] }) {
  const router = useRouter();
  const reading = sources.some((s) => s.status === "pending" || s.status === "reading");

  // While something is being read, check back every few seconds.
  useEffect(() => {
    if (!reading) return;
    const timer = setInterval(() => {
      router.refresh();
    }, 3000);
    return () => {
      clearInterval(timer);
    };
  }, [reading, router]);

  return (
    <section aria-labelledby="sources-heading" className="flex flex-col gap-2">
      <h2 id="sources-heading" className="text-heading font-semibold">
        Sources
      </h2>
      {sources.length === 0 ? (
        <p className="text-small text-muted">Nothing imported yet.</p>
      ) : (
        <ul className="divide-y divide-border rounded-card border border-border bg-surface px-4">
          {sources.map((s) => (
            <Row key={s.id} source={s} />
          ))}
        </ul>
      )}
    </section>
  );
}
