"use client";

import { FileSignature, MessageCircleQuestion, RotateCcw, Scale } from "lucide-react";
import { useState, useTransition } from "react";
import {
  CLAUSES,
  CLAUSE_GROUPS,
  CONTRACT_TEMPLATES,
  TEMPLATES,
  clauseEdited,
  clausesIn,
  type ContractTemplate,
} from "@applyvue/core/deal/contract";
import type { Deal, Terms } from "@applyvue/core/deal/deal";
import {
  CLAUSE_KEYS,
  variablesIn,
  type ClauseKey,
  type DealDoc,
  type VariableKey,
} from "@applyvue/core/deal/document";
import { minorToInput } from "@applyvue/core/deal/edits";
import { parseMajor } from "@applyvue/core/deal/money";
import { Card } from "@applyvue/ui/Card";
import { cx } from "@applyvue/ui/cx";
import { startContract } from "@/lib/deal/actions";
import type { ExplainAnswer } from "@/lib/deal/ai";
import { NumberCell } from "./cells";

/** Shown wherever a contract is made or edited. */
function NotLegalAdvice() {
  return (
    <p className="flex items-start gap-2 rounded-input bg-surface-2 px-3 py-2 text-small text-muted">
      <Scale size={16} className="mt-0.5 shrink-0" aria-hidden />
      Template only, not legal advice. Laws differ by country, so have a lawyer check a contract
      before you rely on it.
    </p>
  );
}

/** The four templates to start the contract from. */
export function ContractStart({
  applicationId,
  onStarted,
}: {
  applicationId: string;
  onStarted: () => void;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <Card title="Start the contract">
      <div className="flex flex-col gap-4">
        <p className="text-body text-muted">
          Pick the closest template. Its clauses read the names, prices and dates from this deal,
          and you can switch each clause on or off and edit its words.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          {CONTRACT_TEMPLATES.map((t) => (
            <button
              key={t}
              type="button"
              disabled={pending}
              onClick={() => {
                start(async () => {
                  const r = await startContract(applicationId, t);
                  if (r.ok) onStarted();
                  else setError(r.error);
                });
              }}
              className="flex flex-col items-start gap-1 rounded-card border border-border p-4 text-left hover:border-accent hover:bg-surface-2 disabled:opacity-50"
            >
              <span className="flex items-center gap-2 text-body font-medium">
                <FileSignature size={16} className="text-accent" aria-hidden />
                {TEMPLATES[t].title}
              </span>
              <span className="text-small text-muted">{TEMPLATES[t].description}</span>
              <span className="text-caption text-muted">{TEMPLATES[t].clauses.length} clauses</span>
            </button>
          ))}
        </div>
        {pending && <p className="text-small text-muted">Starting the contract…</p>}
        {error && (
          <p role="alert" className="text-small text-danger">
            {error}
          </p>
        )}
        <NotLegalAdvice />
      </div>
    </Card>
  );
}

interface Field {
  key: VariableKey;
  label: string;
  /** Which term it edits, and how. */
  edit:
    | { kind: "text"; field: "providerName" | "governingLaw"; placeholder: string }
    | {
        kind: "int";
        field: "paymentDays" | "revisionRounds" | "noticeDays" | "confidentialityYears";
        min: number;
        max: number;
        suffix: string;
      }
    | { kind: "hours" }
    | { kind: "rate" };
}

const FIELDS: Field[] = [
  {
    key: "provider.name",
    label: "Your name or business",
    edit: { kind: "text", field: "providerName", placeholder: "As on your invoices" },
  },
  {
    key: "terms.governing_law",
    label: "Governing law",
    edit: { kind: "text", field: "governingLaw", placeholder: "For example, England and Wales" },
  },
  {
    key: "terms.payment_days",
    label: "Days to pay an invoice",
    edit: { kind: "int", field: "paymentDays", min: 0, max: 365, suffix: "days" },
  },
  {
    key: "terms.revision_rounds",
    label: "Rounds of changes per delivery",
    edit: { kind: "int", field: "revisionRounds", min: 0, max: 20, suffix: "rounds" },
  },
  {
    key: "terms.notice_days",
    label: "Notice to end it",
    edit: { kind: "int", field: "noticeDays", min: 0, max: 365, suffix: "days" },
  },
  {
    key: "terms.confidentiality_years",
    label: "Kept confidential for",
    edit: { kind: "int", field: "confidentialityYears", min: 1, max: 20, suffix: "years" },
  },
  { key: "terms.hourly_rate", label: "Hourly rate", edit: { kind: "rate" } },
  { key: "terms.retainer_hours", label: "Hours each month", edit: { kind: "hours" } },
];

const box = "border-border! bg-surface text-left";
const text =
  "h-9 w-full rounded-input border border-border bg-surface px-2 text-small outline-none focus:border-accent";

/** An integer in a range, or null. */
const intIn = (min: number, max: number) => (s: string) => {
  if (!/^\d{1,4}$/.test(s.trim())) return null;
  const n = Number(s.trim());
  return n >= min && n <= max ? n : null;
};

/** Optional values: empty clears them, so the contract shows "[ADD: …]" again. */
interface Maybe<T> {
  v: T | null;
}

/**
 * The values the contract reads, only the ones its clauses use, so an NDA does not ask for an
 * hourly rate. Also starts again from another template.
 */
export function ContractTerms({
  deal,
  doc,
  apply,
  onTemplate,
}: {
  deal: Deal;
  doc: DealDoc;
  apply: (change: (d: Deal) => Deal) => void;
  onTemplate: (t: ContractTemplate) => void;
}) {
  const used = new Set(variablesIn(doc));
  const fields = FIELDS.filter((f) => used.has(f.key));
  const set = (patch: Partial<Terms>) => {
    apply((d) => ({ ...d, terms: { ...d.terms, ...patch } }));
  };
  return (
    <Card
      title="Contract terms"
      action={
        <select
          aria-label="Start again from a template"
          value=""
          onChange={(e) => {
            const t = CONTRACT_TEMPLATES.find((x) => x === e.target.value);
            if (t) onTemplate(t);
          }}
          className="h-8 rounded-input border border-border bg-surface px-2 text-small"
        >
          <option value="">Start again from…</option>
          {CONTRACT_TEMPLATES.map((t) => (
            <option key={t} value={t}>
              {TEMPLATES[t].title}
            </option>
          ))}
        </select>
      }
    >
      <div className="flex flex-col gap-4">
        <NotLegalAdvice />
        {fields.length > 0 && (
          <div className="grid gap-3 sm:grid-cols-2">
            {fields.map((f) => (
              <label key={f.key} className="flex flex-col gap-1 text-small font-medium">
                {f.label}
                {f.edit.kind === "text" ? (
                  <TextField
                    value={deal.terms[f.edit.field]}
                    placeholder={f.edit.placeholder}
                    onChange={(value) => {
                      if (f.edit.kind === "text") set({ [f.edit.field]: value });
                    }}
                  />
                ) : f.edit.kind === "int" ? (
                  <NumberCell<number>
                    label={f.label}
                    value={deal.terms[f.edit.field]}
                    show={String}
                    parse={intIn(f.edit.min, f.edit.max)}
                    suffix={f.edit.suffix}
                    className={cx(box, "h-9 pr-14")}
                    onChange={(n) => {
                      if (f.edit.kind === "int") set({ [f.edit.field]: n });
                    }}
                  />
                ) : f.edit.kind === "rate" ? (
                  <NumberCell<Maybe<bigint>>
                    label={f.label}
                    value={{ v: deal.terms.hourlyRate }}
                    show={(x) => (x.v === null ? "" : minorToInput(x.v))}
                    parse={(s) => {
                      if (!s.trim()) return { v: null };
                      const m = parseMajor(s);
                      return m !== null && m > 0n ? { v: m } : null;
                    }}
                    suffix={`${deal.currency}/h`}
                    className={cx(box, "h-9 pr-16")}
                    onChange={(x) => {
                      set({ hourlyRate: x.v });
                    }}
                  />
                ) : (
                  <NumberCell<Maybe<number>>
                    label={f.label}
                    value={{ v: deal.terms.retainerHours }}
                    show={(x) => (x.v === null ? "" : String(x.v))}
                    parse={(s) => {
                      if (!s.trim()) return { v: null };
                      const n = intIn(1, 744)(s);
                      return n === null ? null : { v: n };
                    }}
                    suffix="hours"
                    className={cx(box, "h-9 pr-14")}
                    onChange={(x) => {
                      set({ retainerHours: x.v });
                    }}
                  />
                )}
              </label>
            ))}
          </div>
        )}
      </div>
    </Card>
  );
}

function TextField({
  value,
  placeholder,
  onChange,
}: {
  value: string;
  placeholder: string;
  onChange: (v: string) => void;
}) {
  return (
    <input
      className={text}
      value={value}
      maxLength={200}
      placeholder={placeholder}
      onChange={(e) => {
        onChange(e.target.value);
      }}
    />
  );
}

const isNda = (k: ClauseKey) => k.startsWith("nda_");
const SHARED: ClauseKey[] = ["governing_law", "entire", "signatures"];

/**
 * Every clause that fits this kind of contract, grouped, each with a switch and a plain-English
 * hint. An edited clause says so and can go back to the library text.
 */
/** A clause's text without block ids, so an explanation is shown only for the text it explains. */
const clauseSig = (doc: DealDoc, key: ClauseKey): string =>
  JSON.stringify(
    doc.content.find((b) => b.type === "clause" && b.attrs.key === key),
    (k, x: unknown) => (k === "id" ? undefined : x),
  );

type Explained = { sig: string; answer: ExplainAnswer } | "loading";

/** The explanation under a clause: what it says, what it does for you, what to watch. */
function ExplanationBox({ answer }: { answer: ExplainAnswer }) {
  if (!answer.ok)
    return (
      <p role="alert" className="text-caption text-danger">
        {answer.error}
      </p>
    );
  const row = (label: string, text: string) => (
    <p>
      <span className="font-medium text-text">{label} </span>
      {text}
    </p>
  );
  return (
    <div className="mt-1 flex flex-col gap-1.5 rounded-input bg-surface-2 p-2 text-caption text-muted">
      {row("In short:", answer.summary)}
      {row("For you:", answer.forYou)}
      {answer.watchOut && row("Watch out:", answer.watchOut)}
      {answer.changes && row("Your edits:", answer.changes)}
      <p className="text-[11px]">An explanation, not legal advice.</p>
    </div>
  );
}

export function ClauseList({
  doc,
  onToggle,
  onReset,
  onExplain,
}: {
  doc: DealDoc;
  onToggle: (key: ClauseKey, on: boolean) => void;
  onReset: (key: ClauseKey) => void;
  onExplain: (key: ClauseKey) => Promise<ExplainAnswer>;
}) {
  const [explained, setExplained] = useState<Partial<Record<ClauseKey, Explained | undefined>>>({});
  const explain = (k: ClauseKey) => {
    const sig = clauseSig(doc, k);
    setExplained((e) => ({ ...e, [k]: "loading" }));
    void onExplain(k).then((answer) => {
      setExplained((e) => ({ ...e, [k]: { sig, answer } }));
    });
  };
  const on = clausesIn(doc);
  const nda = [...on].some(isNda);
  const fits = CLAUSE_KEYS.filter((k) => (nda ? isNda(k) || SHARED.includes(k) : !isNda(k)));
  return (
    <Card title="Clauses">
      <div className="flex flex-col gap-4">
        {CLAUSE_GROUPS.map((group) => {
          const keys = fits.filter((k) => CLAUSES[k].group === group);
          if (!keys.length) return null;
          return (
            <section key={group} className="flex flex-col gap-1">
              <h3 className="text-caption font-medium uppercase tracking-wide text-muted">
                {group}
              </h3>
              <ul className="flex flex-col">
                {keys.map((k) => {
                  const isOn = on.has(k);
                  const edited = isOn && clauseEdited(doc, k);
                  // An explanation shows only while the clause still says what was explained.
                  const ex = explained[k];
                  const shown =
                    isOn && ex && ex !== "loading" && ex.sig === clauseSig(doc, k)
                      ? ex.answer
                      : null;
                  return (
                    <li key={k} className="flex gap-3 rounded-input px-1 py-2">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={isOn}
                        aria-label={CLAUSES[k].title}
                        onClick={() => {
                          onToggle(k, !isOn);
                        }}
                        className={cx(
                          "mt-0.5 flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition-colors",
                          isOn ? "bg-accent" : "bg-surface-2 ring-1 ring-border",
                        )}
                      >
                        <span
                          className={cx(
                            "size-4 rounded-full bg-white shadow transition-transform",
                            isOn && "translate-x-4",
                          )}
                        />
                      </button>
                      <span className="flex min-w-0 flex-col gap-0.5">
                        <span className="flex flex-wrap items-center gap-2 text-small font-medium">
                          {CLAUSES[k].title}
                          {edited && (
                            <span className="rounded-full border border-border px-1.5 text-caption font-normal text-muted">
                              Edited
                            </span>
                          )}
                        </span>
                        <span className="text-caption text-muted">{CLAUSES[k].hint}</span>
                        <span className="flex flex-wrap gap-x-3">
                          {isOn && (
                            <button
                              type="button"
                              disabled={explained[k] === "loading"}
                              aria-expanded={shown !== null}
                              onClick={() => {
                                if (shown) setExplained((e) => ({ ...e, [k]: undefined }));
                                else explain(k);
                              }}
                              className="inline-flex w-fit items-center gap-1 text-caption font-medium text-accent hover:underline disabled:opacity-60"
                            >
                              <MessageCircleQuestion size={12} aria-hidden />
                              {explained[k] === "loading"
                                ? "Explaining…"
                                : shown
                                  ? "Hide explanation"
                                  : "Explain"}
                            </button>
                          )}
                          {edited && (
                            <button
                              type="button"
                              onClick={() => {
                                onReset(k);
                              }}
                              className="inline-flex w-fit items-center gap-1 text-caption font-medium text-accent hover:underline"
                            >
                              <RotateCcw size={12} aria-hidden /> Use the library text
                            </button>
                          )}
                        </span>
                        {shown && <ExplanationBox answer={shown} />}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>
    </Card>
  );
}
