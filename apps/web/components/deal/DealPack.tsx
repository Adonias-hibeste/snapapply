"use client";

import {
  CircleAlert,
  CircleCheck,
  Eye,
  PencilLine,
  RotateCcw,
  TriangleAlert,
  FileDown,
} from "lucide-react";
import type { Editor, JSONContent } from "@tiptap/react";
import { useRouter } from "next/navigation";
import { useCallback, useMemo, useRef, useState, useTransition } from "react";
import { Card } from "@applyvue/ui/Card";
import { cx } from "@applyvue/ui/cx";
import { newBlockId } from "@applyvue/core/documents";
import { check, type IssueCode } from "@applyvue/core/deal/checker";
import {
  contractTemplate,
  resetClause,
  toggleClause,
  TEMPLATES,
  type ContractTemplate,
} from "@applyvue/core/deal/contract";
import { depositFromSchedule, fillSchedule } from "@applyvue/core/deal/edits";
import { dealSchema, type Deal } from "@applyvue/core/deal/deal";
import {
  DATA_BLOCK_LABELS,
  VARIABLE_LABELS,
  missingIn,
  resolve,
  type DataBlockKey,
  type DealDoc,
  type VariableKey,
} from "@applyvue/core/deal/document";
import { CURRENCIES, type Currency } from "@applyvue/core/deal/money";
import {
  THEMES,
  THEME_STYLES,
  renderBody,
  renderDocument,
  type Theme,
} from "@applyvue/core/deal/render";
import { applyOps, DEAL_DOC_KINDS, type DealState } from "@applyvue/core/deal/ops";
import { suggestions } from "@applyvue/core/deal/suggest";
import { dealToJson } from "@applyvue/core/deal/starter";
import type { DealView } from "@applyvue/editor/deal";
import { restoreDealDocument, saveDealPack } from "@/lib/deal/actions";
import { explainDealClause } from "@/lib/deal/ai";
import type { DealDocKind, DealHistoryEntry, DealPage } from "@/lib/deal/data";
import { longDate } from "@/lib/format";
import { ClauseList, ContractStart, ContractTerms } from "./ContractPanel";
import { AppliedBar, AskDealAi, DealReview, type Proposal } from "./DealAi";
import { DealShareCard } from "./DealShareCard";
import { DealSuggestions } from "./DealSuggestions";
import { DealDocEditor } from "./DealDocEditor";
import { PricesEditor } from "./PricesEditor";
import { TimelineEditor } from "./TimelineEditor";
import { statusText, useAutosave, type SaveStatus } from "./useAutosave";

const input =
  "h-10 w-full rounded-card border border-border bg-surface px-3 text-body outline-none transition-colors focus:border-accent";
const TITLES: Record<DealDocKind, string> = {
  budget: "Budget",
  timeline: "Timeline",
  contract: "Contract",
};
const LABELS: Partial<Record<string, string>> = { ...VARIABLE_LABELS, ...DATA_BLOCK_LABELS };
/** Saves refresh the history at most this often. */
const HISTORY_REFRESH_MS = 10_000;

export function DealPack({ page }: { page: DealPage & { pack: NonNullable<DealPage["pack"]> } }) {
  const router = useRouter();
  const [deal, setDeal] = useState<Deal>(() => dealSchema.parse(page.pack.data));
  const [theme, setTheme] = useState<Theme>(page.pack.theme);
  const [tab, setTab] = useState<DealDocKind>(page.documents[0]?.kind ?? "budget");
  const [preview, setPreview] = useState(false);
  // The text each editor holds now, for the preview and the checks.
  const [texts, setTexts] = useState<Record<string, DealDoc>>(() =>
    Object.fromEntries(page.documents.map((d) => [d.id, d.content])),
  );
  // After a restore, the editor starts again from the restored text.
  const [restored, setRestored] = useState<
    Record<string, { version: number; content: DealDoc; n: number }>
  >({});

  const latest = useRef({ deal, theme });
  latest.current = { deal, theme };
  const lastRefresh = useRef(Date.now());
  const refreshSoon = useCallback(() => {
    if (Date.now() - lastRefresh.current > HISTORY_REFRESH_MS) {
      lastRefresh.current = Date.now();
      router.refresh();
    }
  }, [router]);
  const [docStatus, setDocStatus] = useState<Record<string, SaveStatus>>({});
  const save = useAutosave(page.pack.version, (base) =>
    saveDealPack(
      page.pack.id,
      base,
      latest.current.theme,
      JSON.stringify(dealToJson(latest.current.deal)),
    ),
  );

  const markChanged = save.changed;
  const apply = useCallback(
    (change: (d: Deal) => Deal) => {
      setDeal(change);
      markChanged();
    },
    [markChanged],
  );
  const update = (patch: Partial<Deal>) => {
    apply((d) => ({ ...d, ...patch }));
  };

  const result = useMemo(() => check(deal), [deal]);
  const ctx = useMemo(() => ({ deal, result }), [deal, result]);
  const view = useMemo<DealView>(
    () => ({
      value: (k) => resolve(k as VariableKey, ctx),
      label: (k) => LABELS[k] ?? k,
      table: (k) =>
        renderBody(
          {
            type: "doc",
            content: [{ type: "dataBlock", attrs: { id: "view", key: k as DataBlockKey } }],
          },
          ctx,
        ),
    }),
    [ctx],
  );

  const doc = page.documents.find((d) => d.kind === tab);
  const current = doc ? (texts[doc.id] ?? doc.content) : null;

  // Documents are changed from outside the editor (clause switches, a new template, AI changes)
  // through the editor itself, so each change is one undo step and autosaves like typing.
  const editors = useRef(new Map<string, Editor>());
  const contract = page.documents.find((d) => d.kind === "contract");
  const setDoc = (kind: DealDocKind, next: DealDoc, show?: string) => {
    const d = page.documents.find((x) => x.kind === kind);
    const editor = d && editors.current.get(d.id);
    if (!d || !editor) return;
    editor.commands.setContent(next as JSONContent, { emitUpdate: true });
    if (show)
      requestAnimationFrame(() => {
        editor.view.dom
          .querySelector(`section[data-key="${show}"]`)
          ?.scrollIntoView({ block: "center", behavior: "smooth" });
      });
  };
  const changeContract = (change: (d: DealDoc) => DealDoc, show?: string) => {
    if (!contract) return;
    const before = texts[contract.id] ?? contract.content;
    const next = change(before);
    if (next !== before) setDoc("contract", next, show);
  };

  // AI changes: the deal and documents as shown now go with the ask; the answer is reviewed.
  const dealState = useMemo<DealState>(
    () => ({
      deal,
      docs: Object.fromEntries(page.documents.map((d) => [d.kind, texts[d.id] ?? d.content])),
    }),
    [deal, texts, page.documents],
  );
  const stateRef = useRef(dealState);
  stateRef.current = dealState;
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const tips = useMemo(() => suggestions(dealState), [dealState]);
  const [applied, setApplied] = useState<{
    count: number;
    before: DealState;
    fromAi: boolean;
  } | null>(null);
  const putState = (from: DealState, to: DealState) => {
    if (to.deal !== from.deal) apply(() => to.deal);
    for (const kind of DEAL_DOC_KINDS) {
      const next = to.docs[kind];
      if (next && next !== from.docs[kind]) setDoc(kind, next);
    }
  };
  const fromTemplate = (t: ContractTemplate) => {
    if (
      window.confirm(
        `Start again from the ${TEMPLATES[t].title.toLowerCase()}? Your clause edits go to History, where you can restore them.`,
      )
    )
      changeContract(() => contractTemplate(t, newBlockId));
  };
  const missing = page.documents.flatMap((d) =>
    missingIn(texts[d.id] ?? d.content, ctx).map((k) => ({ doc: TITLES[d.kind], key: k })),
  );
  const errors = result.issues.filter((i) => i.severity === "error");
  const warnings = result.issues.filter((i) => i.severity === "warning");

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="flex min-w-0 flex-col gap-3">
        {proposal && (
          <DealReview
            key={`${proposal.task}:${String(proposal.ops.length)}:${proposal.note}`}
            proposal={proposal}
            state={dealState}
            onDiscard={() => {
              setProposal(null);
            }}
            onApply={(next, count) => {
              const before = stateRef.current;
              putState(before, next);
              setProposal(null);
              setApplied({ count, before, fromAi: proposal.task !== "suggestion" });
            }}
          />
        )}
        {applied && !proposal && (
          <AppliedBar
            count={applied.count}
            fromAi={applied.fromAi}
            onUndo={() => {
              putState(stateRef.current, applied.before);
              setApplied(null);
            }}
          />
        )}
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="tablist"
            aria-label="Documents"
            className="flex gap-1 rounded-card border border-border bg-surface p-1"
          >
            {DEAL_DOC_KINDS.map((kind) => (
              <button
                key={kind}
                type="button"
                role="tab"
                aria-selected={tab === kind}
                onClick={() => {
                  setTab(kind);
                }}
                className={cx(
                  "h-8 rounded-input px-3 text-small font-medium",
                  tab === kind ? "bg-surface-2 text-text" : "text-muted hover:text-text",
                )}
              >
                {TITLES[kind]}
              </button>
            ))}
          </div>
          {doc && (
            <a
              href={`/app/applications/${page.applicationId}/deal/docx/${doc.kind}`}
              title="Download as Word, as last saved"
              className="ml-auto inline-flex h-9 items-center gap-2 rounded-card border border-border bg-surface px-3 text-small font-medium hover:bg-surface-2"
            >
              <FileDown size={16} aria-hidden />
              Word
            </a>
          )}
          <button
            type="button"
            disabled={!doc}
            aria-pressed={preview}
            onClick={() => {
              setPreview((p) => !p);
            }}
            className={cx(
              "inline-flex h-9 items-center gap-2 rounded-card border border-border bg-surface px-3 text-small font-medium hover:bg-surface-2 disabled:opacity-40",
              !doc && "ml-auto",
            )}
          >
            {preview ? <PencilLine size={16} aria-hidden /> : <Eye size={16} aria-hidden />}
            {preview ? "Edit" : "Preview"}
          </button>
        </div>
        {!preview && tab === "budget" && <PricesEditor deal={deal} result={result} apply={apply} />}
        {!preview && tab === "timeline" && (
          <TimelineEditor deal={deal} result={result} apply={apply} />
        )}
        {tab === "contract" && !contract && (
          <ContractStart
            applicationId={page.applicationId}
            onStarted={() => {
              const name = page.profileName;
              if (name && !deal.terms.providerName.trim())
                apply((d) => ({ ...d, terms: { ...d.terms, providerName: name } }));
              router.refresh();
            }}
          />
        )}
        {!preview && tab === "contract" && contract && (
          <ContractTerms
            deal={deal}
            doc={texts[contract.id] ?? contract.content}
            apply={apply}
            onTemplate={fromTemplate}
          />
        )}
        {doc && current && preview && (
          <iframe
            title={`${TITLES[doc.kind]} preview`}
            // No scripts, no forms, no navigation: the renderer's HTML is shown and nothing else.
            sandbox=""
            srcDoc={renderDocument(current, ctx, theme, `${TITLES[doc.kind]} · ${page.title}`)}
            className="h-[75vh] w-full rounded-card border border-border bg-white"
          />
        )}
        {page.documents.map((d) => {
          const r = restored[d.id];
          return (
            <div key={`${d.id}:${String(r?.n ?? 0)}`} hidden={preview || d.kind !== tab}>
              <DealDocEditor
                documentId={d.id}
                version={r?.version ?? d.version}
                content={r?.content ?? d.content}
                view={view}
                label={`${TITLES[d.kind]} text`}
                onChange={(next) => {
                  setTexts((t) => ({ ...t, [d.id]: next }));
                }}
                onSaved={refreshSoon}
                onStatus={(st) => {
                  setDocStatus((m) => (m[d.id] === st ? m : { ...m, [d.id]: st }));
                }}
                onEditor={(e) => {
                  if (e) editors.current.set(d.id, e);
                  else editors.current.delete(d.id);
                }}
              />
            </div>
          );
        })}
      </div>

      <aside className="flex flex-col gap-5">
        <AskDealAi
          applicationId={page.applicationId}
          hasContract={Boolean(contract)}
          state={() => stateRef.current}
          onProposal={(p) => {
            setApplied(null);
            setProposal(p);
          }}
        />
        <Card
          title="Details"
          action={
            <span
              role="status"
              className={cx(
                "text-caption",
                save.status === "conflict" || save.status === "failed"
                  ? "text-danger"
                  : "text-muted",
              )}
            >
              {statusText(save.status)}
            </span>
          }
        >
          <div className="flex flex-col gap-3">
            <label className="flex flex-col gap-1.5 text-small font-medium">
              Client name
              <input
                className={input}
                value={deal.client.name}
                maxLength={200}
                onChange={(e) => {
                  update({ client: { ...deal.client, name: e.target.value } });
                }}
              />
            </label>
            <label className="flex flex-col gap-1.5 text-small font-medium">
              Company
              <input
                className={input}
                value={deal.client.company ?? ""}
                maxLength={200}
                onChange={(e) => {
                  update({ client: { ...deal.client, company: e.target.value || null } });
                }}
              />
            </label>
            <label className="flex flex-col gap-1.5 text-small font-medium">
              Currency
              <select
                className={input}
                value={deal.currency}
                onChange={(e) => {
                  update({ currency: e.target.value as Currency });
                }}
              >
                {CURRENCIES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="flex flex-col gap-1.5 text-small font-medium">
                Start
                <input
                  type="date"
                  className={input}
                  value={deal.startDate}
                  required
                  onChange={(e) => {
                    if (/^\d{4}-\d{2}-\d{2}$/.test(e.target.value))
                      update({ startDate: e.target.value });
                  }}
                />
              </label>
              <label className="flex flex-col gap-1.5 text-small font-medium">
                Deadline
                <input
                  type="date"
                  className={input}
                  value={deal.deadline ?? ""}
                  onChange={(e) => {
                    update({
                      deadline: /^\d{4}-\d{2}-\d{2}$/.test(e.target.value) ? e.target.value : null,
                    });
                  }}
                />
              </label>
            </div>
            <fieldset className="flex flex-col gap-1.5">
              <legend className="mb-1.5 text-small font-medium">Theme</legend>
              <div className="grid grid-cols-3 gap-2">
                {THEMES.map((t) => {
                  const s = THEME_STYLES[t];
                  return (
                    <button
                      key={t}
                      type="button"
                      aria-pressed={theme === t}
                      onClick={() => {
                        setTheme(t);
                        save.changed();
                      }}
                      className={cx(
                        "flex flex-col items-start gap-1 rounded-input border p-2 text-left text-caption",
                        theme === t
                          ? "border-accent ring-1 ring-accent"
                          : "border-border hover:bg-surface-2",
                      )}
                    >
                      <span
                        className="flex h-5 w-full overflow-hidden rounded-sm border border-border"
                        aria-hidden
                      >
                        <span className="flex-1" style={{ background: s.paper }} />
                        <span className="w-3" style={{ background: s.accent }} />
                      </span>
                      {s.label}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          </div>
        </Card>

        <DealShareCard
          applicationId={page.applicationId}
          share={page.share}
          saved={save.status === "saved" && Object.values(docStatus).every((st) => st === "saved")}
          state={() => stateRef.current}
          onProposal={(p) => {
            setApplied(null);
            setProposal(p);
          }}
          profileName={page.profileName}
        />

        <DealSuggestions
          items={tips}
          onFix={(t) => {
            if (t.review) {
              setApplied(null);
              setProposal({ task: "suggestion", ops: t.ops, note: t.detail, model: "rules" });
              return;
            }
            const before = stateRef.current;
            const r = applyOps(before, t.ops, newBlockId);
            if (!r.changes.length) return;
            putState(before, r.state);
            setApplied({ count: r.changes.length, before, fromAi: false });
          }}
          onDismiss={(t) => {
            apply((d) => ({ ...d, dismissed: [...new Set([...d.dismissed, t.id])] }));
          }}
        />

        <Card title="Checks">
          <Checks
            errors={errors.map((i) => ({ text: i.message, fix: fixFor(i.code, apply) }))}
            missing={missing.map(
              (m) => `${m.doc}: add the ${VARIABLE_LABELS[m.key].toLowerCase()}.`,
            )}
            warnings={warnings.map((i) => i.message)}
          />
        </Card>

        {contract && tab === "contract" && (
          <ClauseList
            doc={texts[contract.id] ?? contract.content}
            onToggle={(key, on) => {
              changeContract((d) => toggleClause(d, key, on, newBlockId), on ? key : undefined);
            }}
            onReset={(key) => {
              changeContract((d) => resetClause(d, key, newBlockId), key);
            }}
            onExplain={(key) =>
              explainDealClause(page.applicationId, key, JSON.stringify(stateRef.current, bigints))
            }
          />
        )}

        {doc && (
          <DocHistory
            entries={doc.history}
            onRestore={async (entry) => {
              const base = restored[doc.id]?.version ?? doc.version;
              const r = await restoreDealDocument(page.applicationId, entry.id, base);
              if (!r.ok) return r.error;
              setRestored((s) => ({
                ...s,
                [doc.id]: { version: r.version, content: r.content, n: (s[doc.id]?.n ?? 0) + 1 },
              }));
              setTexts((t) => ({ ...t, [doc.id]: r.content }));
              return null;
            }}
          />
        )}
      </aside>
    </div>
  );
}

const bigints = (_: string, v: unknown) => (typeof v === "bigint" ? v.toString() : v);

/** The one-click fix for a check, where there is an obvious one. */
function fixFor(code: IssueCode, apply: (change: (d: Deal) => Deal) => void): Fix | undefined {
  if (code === "schedule_not_full") {
    return {
      label: "Make the last payment fill it",
      run: () => {
        apply((d) => fillSchedule(d) ?? d);
      },
    };
  }
  if (code === "deposit_mismatch" || code === "no_deposit_step") {
    return {
      label: "Match the deposit to the schedule",
      run: () => {
        apply(depositFromSchedule);
      },
    };
  }
  return undefined;
}

interface Fix {
  label: string;
  run: () => void;
}

function Checks({
  errors,
  missing,
  warnings,
}: {
  errors: { text: string; fix: Fix | undefined }[];
  missing: string[];
  warnings: string[];
}) {
  if (!errors.length && !missing.length && !warnings.length) {
    return (
      <p className="flex items-center gap-2 text-small text-success">
        <CircleCheck size={16} aria-hidden /> Prices, payments and dates add up.
      </p>
    );
  }
  const row = (text: string, kind: "error" | "warning", i: number, fix?: Fix) => (
    <li key={`${kind}${String(i)}`} className="flex gap-2 text-small">
      {kind === "error" ? (
        <CircleAlert size={16} className="mt-0.5 shrink-0 text-danger" aria-label="Must fix" />
      ) : (
        <TriangleAlert
          size={16}
          className="mt-0.5 shrink-0 text-warning"
          aria-label="Worth a look"
        />
      )}
      <span className="flex flex-col items-start gap-1">
        {text}
        {fix && (
          <button
            type="button"
            onClick={fix.run}
            className="text-small font-medium text-accent hover:underline"
          >
            {fix.label}
          </button>
        )}
      </span>
    </li>
  );
  return (
    <ul className="flex flex-col gap-2">
      {errors.map((e, i) => row(e.text, "error", i, e.fix))}
      {missing.map((t, i) => row(t, "error", errors.length + i))}
      {warnings.map((t, i) => row(t, "warning", i))}
    </ul>
  );
}

function entryLabel(e: DealHistoryEntry): string {
  if (e.source === "template") return "Started from the template";
  if (e.source === "restore") return `Restored version ${String(e.restoredFrom ?? "")}`;
  if (e.source === "ai_edit") return "AI edit";
  return "Edited";
}

/** Every version of the open document, newest first; restoring adds a new one. */
function DocHistory({
  entries,
  onRestore,
}: {
  entries: DealHistoryEntry[];
  onRestore: (e: DealHistoryEntry) => Promise<string | null>;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (!entries.length) return null;
  return (
    <Card title="History">
      <ol className="flex flex-col gap-1">
        {entries.map((e, i) => (
          <li key={e.id} className="rounded-input">
            <button
              type="button"
              aria-expanded={open === e.id}
              onClick={() => {
                setOpen(open === e.id ? null : e.id);
              }}
              className="flex w-full items-center justify-between gap-2 rounded-input px-2 py-1.5 text-left text-small hover:bg-surface-2"
            >
              <span>{entryLabel(e)}</span>
              <span className="text-caption text-muted">
                {i === 0 ? "Current" : longDate(e.savedAt)}
              </span>
            </button>
            {open === e.id && (
              <div className="flex flex-col gap-2 px-2 pb-2">
                <p className="line-clamp-6 whitespace-pre-wrap text-caption text-muted">{e.text}</p>
                {i > 0 && (
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => {
                      start(async () => {
                        setError(await onRestore(e));
                      });
                    }}
                    className="inline-flex w-fit items-center gap-1.5 text-small font-medium text-accent hover:underline disabled:opacity-50"
                  >
                    <RotateCcw size={14} aria-hidden /> Restore this version
                  </button>
                )}
              </div>
            )}
          </li>
        ))}
      </ol>
      {error && (
        <p role="alert" className="mt-2 text-small text-danger">
          {error}
        </p>
      )}
    </Card>
  );
}
