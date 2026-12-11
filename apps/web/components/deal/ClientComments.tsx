"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, ListChecks, RotateCcw, Sparkles } from "lucide-react";
import { Button } from "@applyvue/ui/Button";
import type { DealState } from "@applyvue/core/deal/ops";
import { applyCommentWithAi, summarizeComments, type SummaryAnswer } from "@/lib/deal/ai";
import type { DealComment } from "@/lib/deal/data";
import { resolveDealComment } from "@/lib/deal/share";
import { longDate } from "@/lib/format";
import type { Proposal } from "./DealAi";

const DOC_TITLES = { budget: "Budget", timeline: "Timeline", contract: "Contract" } as const;
const KIND_LABELS = {
  change: "Change",
  question: "Question",
  concern: "Concern",
  approval: "Happy with",
} as const;
const bigints = (_: string, v: unknown) => (typeof v === "bigint" ? v.toString() : v);

type Summary = Extract<SummaryAnswer, { ok: true }>;

/**
 * The client's comments on the deal pack: Apply with AI turns one into changes for the usual
 * review, Summarise groups the open ones, and each can be resolved or reopened.
 */
export function ClientComments({
  applicationId,
  comments,
  state,
  onProposal,
}: {
  applicationId: string;
  comments: DealComment[];
  state: () => DealState;
  onProposal: (p: Proposal) => void;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [showResolved, setShowResolved] = useState(false);
  // Oldest first, in the order the client wrote them.
  const open = comments
    .filter((c) => !c.resolved)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const resolved = comments.filter((c) => c.resolved);
  // Numbers for the open comments, so summary points can point at them.
  const number = new Map(open.map((c, i) => [c.id, i + 1]));

  const apply = (c: DealComment) => {
    setError(null);
    setBusy(`apply:${c.id}`);
    start(async () => {
      const r = await applyCommentWithAi(applicationId, c.id, JSON.stringify(state(), bigints));
      setBusy(null);
      if (!r.ok) {
        setError(r.error);
        return;
      }
      onProposal({
        task: "comment",
        source: `${c.authorName} asked: "${c.body.length > 200 ? `${c.body.slice(0, 197)}...` : c.body}"`,
        ops: r.ops,
        note: r.note,
        model: r.model,
      });
    });
  };

  const setResolved = (c: DealComment, value: boolean) => {
    setError(null);
    setBusy(`resolve:${c.id}`);
    start(async () => {
      const r = await resolveDealComment(applicationId, c.id, value);
      setBusy(null);
      if (!r.ok) setError(r.error);
      else router.refresh();
    });
  };

  const summarise = () => {
    setError(null);
    setBusy("summary");
    start(async () => {
      const r = await summarizeComments(applicationId);
      setBusy(null);
      if (r.ok) setSummary(r);
      else setError(r.error);
    });
  };

  return (
    <div className="flex flex-col gap-2 border-t border-border pt-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-semibold">
          Client comments{open.length ? ` (${String(open.length)} open)` : ""}
        </h3>
        {open.length >= 2 && (
          <Button variant="ghost" icon={ListChecks} disabled={pending} onClick={summarise}>
            {busy === "summary" ? "Summarising…" : "Summarise"}
          </Button>
        )}
      </div>
      {error && (
        <p role="alert" className="text-danger">
          {error}
        </p>
      )}

      {summary && (
        <section
          aria-label="Summary of open comments"
          className="flex flex-col gap-1.5 rounded-input border border-accent/40 px-2 py-2"
        >
          <p>{summary.overview}</p>
          <ul className="flex flex-col gap-1">
            {summary.points.map((p) => (
              <li key={`${p.kind}:${p.text}`} className="flex flex-wrap gap-x-1.5">
                <span className="font-medium">{KIND_LABELS[p.kind]}:</span>
                <span>{p.text}</span>
                <span className="text-caption text-muted">
                  (
                  {p.commentIds
                    .map((id) => number.get(id))
                    .filter((n) => n !== undefined)
                    .map((n) => `#${String(n)}`)
                    .join(", ")}
                  )
                </span>
              </li>
            ))}
          </ul>
          <button
            type="button"
            className="self-start text-caption text-muted hover:text-text"
            onClick={() => {
              setSummary(null);
            }}
          >
            Hide summary
          </button>
        </section>
      )}

      {open.length === 0 && <p className="text-muted">All comments are resolved.</p>}
      <ol className="flex flex-col gap-2">
        {open.map((c) => (
          <li key={c.id} className="rounded-input bg-surface-2 px-2 py-1.5">
            <p className="text-caption text-muted">
              #{String(number.get(c.id) ?? 0)} · {c.authorName} · {longDate(c.createdAt)} · v
              {String(c.sendN)}
              {c.docKind ? ` · ${DOC_TITLES[c.docKind]}` : ""}
            </p>
            <p className="mt-0.5 whitespace-pre-wrap">{c.body}</p>
            <div className="mt-1 flex flex-wrap gap-1">
              <Button
                variant="ghost"
                icon={Sparkles}
                className="h-7 px-2 text-small"
                disabled={pending}
                onClick={() => {
                  apply(c);
                }}
              >
                {busy === `apply:${c.id}` ? "Reading…" : "Apply with AI"}
              </Button>
              <Button
                variant="ghost"
                icon={Check}
                className="h-7 px-2 text-small"
                disabled={pending}
                onClick={() => {
                  setResolved(c, true);
                }}
              >
                Resolve
              </Button>
            </div>
          </li>
        ))}
      </ol>

      {resolved.length > 0 && (
        <>
          <button
            type="button"
            className="self-start text-caption text-muted hover:text-text"
            aria-expanded={showResolved}
            onClick={() => {
              setShowResolved((v) => !v);
            }}
          >
            {showResolved ? "Hide" : "Show"} {String(resolved.length)} resolved
          </button>
          {showResolved && (
            <ol className="flex flex-col gap-2">
              {resolved.map((c) => (
                <li
                  key={c.id}
                  className="rounded-input border border-border px-2 py-1.5 text-muted"
                >
                  <p className="text-caption">
                    {c.authorName} · {longDate(c.createdAt)} · v{String(c.sendN)}
                  </p>
                  <p className="mt-0.5 whitespace-pre-wrap">{c.body}</p>
                  <Button
                    variant="ghost"
                    icon={RotateCcw}
                    className="mt-1 h-7 px-2 text-small"
                    disabled={pending}
                    onClick={() => {
                      setResolved(c, false);
                    }}
                  >
                    Reopen
                  </Button>
                </li>
              ))}
            </ol>
          )}
        </>
      )}
    </div>
  );
}
