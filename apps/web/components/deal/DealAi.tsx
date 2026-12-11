"use client";

import { FileSignature, ScrollText, ShieldAlert, Sparkles, Undo2, Wand2 } from "lucide-react";
import { useMemo, useState, useTransition } from "react";
import { Button } from "@applyvue/ui/Button";
import { Card } from "@applyvue/ui/Card";
import { cx } from "@applyvue/ui/cx";
import type { DealTask } from "@applyvue/ai/deal/dealAi";
import { check } from "@applyvue/core/deal/checker";
import { diffText } from "@applyvue/core/diff";
import { newBlockId } from "@applyvue/core/documents";
import { applyOps, type DealChange, type DealOp, type DealState } from "@applyvue/core/deal/ops";
import { askDealAi } from "@/lib/deal/ai";

export interface Proposal {
  /** Which ask it answers; "suggestion" for a smart suggestion's contract fix. */
  task: DealTask | "suggestion" | "comment";
  /** Where the request came from, shown above the changes (a client's comment). */
  source?: string;
  ops: DealOp[];
  note: string;
  model: string;
}

const AREA: Record<DealChange["area"], string> = {
  prices: "Prices",
  payments: "Payments",
  timeline: "Timeline",
  terms: "Contract terms",
  contract: "Contract",
  text: "Text",
};

/** The box in the sidebar: an instruction, or one of the two ready-made asks. */
export function AskDealAi({
  applicationId,
  hasContract,
  state,
  onProposal,
}: {
  applicationId: string;
  hasContract: boolean;
  /** What the page shows now, sent with the ask. */
  state: () => DealState;
  onProposal: (p: Proposal) => void;
}) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [running, setRunning] = useState<DealTask | null>(null);

  const run = (task: DealTask) => {
    if (task === "deal_edit" && !text.trim()) return;
    setError(null);
    setRunning(task);
    start(async () => {
      const s = state();
      const json = JSON.stringify(s, (_, v: unknown) => (typeof v === "bigint" ? v.toString() : v));
      const r = await askDealAi(applicationId, task, text, json);
      setRunning(null);
      if (!r.ok) {
        setError(r.error);
        return;
      }
      onProposal({ task, ops: r.ops, note: r.note, model: r.model });
      if (task === "deal_edit") setText("");
    });
  };
  const disabled = pending;

  return (
    <Card title="Ask AI">
      <form
        className="flex flex-col gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          run("deal_edit");
        }}
      >
        <label className="sr-only" htmlFor="deal-ai-ask">
          What to change
        </label>
        <textarea
          id="deal-ai-ask"
          value={text}
          maxLength={500}
          rows={3}
          onChange={(e) => {
            setText(e.target.value);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              run("deal_edit");
            }
          }}
          placeholder="Deposit 40%, payment within 30 days, add hosting for $200"
          className="w-full resize-y rounded-card border border-border bg-surface px-3 py-2 text-small outline-none focus:border-accent"
        />
        <Button type="submit" variant="primary" icon={Wand2} disabled={disabled || !text.trim()}>
          {running === "deal_edit" ? "Working…" : "Suggest changes"}
        </Button>
        <div className="grid grid-cols-2 gap-2">
          <Button
            type="button"
            icon={ScrollText}
            disabled={disabled}
            onClick={() => {
              run("deal_draft");
            }}
          >
            {running === "deal_draft" ? "Drafting…" : "Draft from job"}
          </Button>
          <Button
            type="button"
            icon={FileSignature}
            disabled={disabled || !hasContract}
            title={hasContract ? undefined : "Start the contract first"}
            onClick={() => {
              run("deal_clauses");
            }}
          >
            {running === "deal_clauses" ? "Thinking…" : "Suggest clauses"}
          </Button>
        </div>
        <p className="text-caption text-muted">Nothing changes until you review and apply it.</p>
        {error && (
          <p role="alert" className="text-small text-danger">
            {error}
          </p>
        )}
      </form>
    </Card>
  );
}

/** Before and after; text changes as a word diff. */
function BeforeAfter({ change }: { change: DealChange }) {
  const { before, after } = change;
  if (!before || !after) {
    const text = before || after;
    return (
      <p
        className={cx(
          "whitespace-pre-wrap rounded-input px-2 py-1.5 text-caption",
          before ? "bg-danger/10 text-muted line-through" : "bg-success/10",
        )}
      >
        {text}
      </p>
    );
  }
  if (change.area === "contract" || change.area === "text") {
    const parts = diffText(before, after);
    const out: React.ReactNode[] = [];
    let at = 0;
    parts.forEach((p, i) => {
      if (p.from > at) out.push(before.slice(at, p.from));
      if (p.to > p.from)
        out.push(
          <del key={`d${String(i)}`} className="bg-danger/15 text-danger">
            {before.slice(p.from, p.to)}
          </del>,
        );
      if (p.insert)
        out.push(
          <ins key={`i${String(i)}`} className="bg-success/15 text-success no-underline">
            {p.insert}
          </ins>,
        );
      at = p.to;
    });
    out.push(before.slice(at));
    return (
      <p className="max-h-60 overflow-auto whitespace-pre-wrap rounded-input bg-surface-2 px-2 py-1.5 text-caption">
        {out}
      </p>
    );
  }
  return (
    <div className="grid gap-1 text-caption sm:grid-cols-2">
      <p className="whitespace-pre-wrap rounded-input bg-danger/10 px-2 py-1.5 text-muted">
        <span className="sr-only">Before: </span>
        {before}
      </p>
      <p className="whitespace-pre-wrap rounded-input bg-success/10 px-2 py-1.5">
        <span className="sr-only">After: </span>
        {after}
      </p>
    </div>
  );
}

/**
 * The review: every change with a box to keep it. Changes that give ground start unticked;
 * contract changes are marked and always shown in full. What is ticked is previewed live,
 * checks included, so a change that depends on another one says so before anything is applied.
 */
export function DealReview({
  proposal,
  state,
  onApply,
  onDiscard,
}: {
  proposal: Proposal;
  state: DealState;
  onApply: (next: DealState, count: number) => void;
  onDiscard: () => void;
}) {
  // Everything the model sent, previewed once, for the list.
  const all = useMemo(() => applyOps(state, proposal.ops, newBlockId), [state, proposal.ops]);
  const [picked, setPicked] = useState<Set<number>>(
    () => new Set(all.changes.filter((c) => !c.weakens).map((c) => c.index)),
  );
  const chosen = useMemo(
    () =>
      applyOps(
        state,
        proposal.ops.filter((_, i) => picked.has(i)),
        newBlockId,
      ),
    [state, proposal.ops, picked],
  );
  const result = useMemo(() => check(chosen.state.deal), [chosen.state.deal]);
  const before = useMemo(() => check(state.deal), [state.deal]);
  // New errors only: the user already knows about the old ones.
  const known = new Set(before.issues.map((i) => i.message));
  const newErrors = result.issues.filter((i) => i.severity === "error" && !known.has(i.message));
  // Positions in the picked list, so a skip can be pinned to its change.
  const pickedIdx = proposal.ops.map((_, i) => i).filter((i) => picked.has(i));
  const skipsFor = (index: number) =>
    chosen.skipped.filter((s) => pickedIdx[s.index] === index).map((s) => s.reason);
  const toggle = (i: number) => {
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(i)) n.delete(i);
      else n.add(i);
      return n;
    });
  };
  const applicable = chosen.changes.length;

  return (
    <section
      aria-label="AI changes to review"
      className="flex flex-col gap-3 rounded-card border border-accent/40 bg-surface p-4 shadow-sm"
    >
      <header className="flex items-start gap-2">
        <Sparkles size={18} className="mt-0.5 shrink-0 text-accent" aria-hidden />
        <div className="flex flex-col gap-0.5">
          <h2 className="text-body font-semibold">
            {all.changes.length
              ? `Review ${String(all.changes.length)} ${all.changes.length === 1 ? "change" : "changes"}`
              : "No changes"}
          </h2>
          {proposal.source && (
            <p className="text-small whitespace-pre-wrap text-text">{proposal.source}</p>
          )}
          {proposal.note && <p className="text-small text-muted">{proposal.note}</p>}
        </div>
      </header>

      {all.changes.length > 0 && (
        <ul className="flex flex-col gap-2">
          {all.changes.map((c) => {
            const on = picked.has(c.index);
            const skips = on ? skipsFor(c.index) : [];
            return (
              <li
                key={c.index}
                className={cx(
                  "flex flex-col gap-2 rounded-input border p-3",
                  c.weakens ? "border-warning/50" : "border-border",
                  !on && "opacity-70",
                )}
              >
                <label className="flex cursor-pointer items-start gap-2">
                  <input
                    type="checkbox"
                    checked={on}
                    onChange={() => {
                      toggle(c.index);
                    }}
                    className="mt-1 size-4 accent-[var(--color-accent)]"
                  />
                  <span className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="flex flex-wrap items-center gap-1.5">
                      <span className="text-small font-medium">{c.title}</span>
                      <span className="rounded-full bg-surface-2 px-2 py-0.5 text-caption text-muted">
                        {AREA[c.area]}
                      </span>
                      {c.review && (
                        <span className="rounded-full bg-accent/10 px-2 py-0.5 text-caption text-accent">
                          Contract change: read it first
                        </span>
                      )}
                    </span>
                    {c.reason && <span className="text-caption text-muted">{c.reason}</span>}
                  </span>
                </label>
                {c.weakens && (
                  <p className="flex items-center gap-1.5 text-caption font-medium text-warning">
                    <ShieldAlert size={14} aria-hidden /> {c.weakens}. Left unticked so you decide.
                  </p>
                )}
                <BeforeAfter change={c} />
                {skips.map((s) => (
                  <p key={s} className="text-caption text-danger">
                    Can't apply with your current picks: {s}
                  </p>
                ))}
              </li>
            );
          })}
        </ul>
      )}

      {all.skipped.length > 0 && (
        <details className="text-caption text-muted">
          <summary className="cursor-pointer">
            {all.skipped.length} suggested {all.skipped.length === 1 ? "change" : "changes"}{" "}
            couldn't be used
          </summary>
          <ul className="mt-1 list-disc pl-5">
            {all.skipped.map((s) => (
              <li key={s.index}>{s.reason}</li>
            ))}
          </ul>
        </details>
      )}

      {newErrors.length > 0 && (
        <div role="status" className="rounded-input bg-danger/10 p-2 text-caption text-danger">
          After these changes: {newErrors.map((e) => e.message).join(" ")}
        </div>
      )}

      <footer className="flex flex-wrap items-center justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onDiscard}>
          Discard
        </Button>
        <Button
          type="button"
          variant="primary"
          disabled={!applicable}
          onClick={() => {
            onApply(chosen.state, applicable);
          }}
        >
          {applicable
            ? `Apply ${String(applicable)} ${applicable === 1 ? "change" : "changes"}`
            : "Apply"}
        </Button>
      </footer>
    </section>
  );
}

/** After applying: one click puts the deal and every document back as they were. */
export function AppliedBar({
  count,
  fromAi,
  onUndo,
}: {
  count: number;
  fromAi: boolean;
  onUndo: () => void;
}) {
  return (
    <div
      role="status"
      className="flex items-center justify-between gap-2 rounded-card border border-border bg-surface px-3 py-2 text-small"
    >
      <span>
        {fromAi
          ? `Applied ${String(count)} AI ${count === 1 ? "change" : "changes"}.`
          : "Applied the suggestion."}
      </span>
      <Button type="button" variant="ghost" icon={Undo2} onClick={onUndo}>
        Undo
      </Button>
    </div>
  );
}
