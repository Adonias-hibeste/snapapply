"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, MessageSquare } from "lucide-react";
import { Button } from "@applyvue/ui/Button";
import { check } from "@applyvue/core/deal/checker";
import { dealSchema } from "@applyvue/core/deal/deal";
import type { DealDoc } from "@applyvue/core/deal/document";
import { format, type Currency } from "@applyvue/core/deal/money";
import type { DealDocKind } from "@applyvue/core/deal/ops";
import { lineAmount } from "@applyvue/core/deal/pricing";
import { renderDocument, type Theme } from "@applyvue/core/deal/render";
import { dueOnSigning } from "@applyvue/core/deal/sign";
import type { ClientComment, ShownSignature } from "@/lib/deal/client";
import { longDate } from "@/lib/format";
import { acceptDeal, addComment, setAddons } from "./actions";
import { SignForm, SignatureStatus } from "./SignForm";

const TITLES: Record<DealDocKind, string> = {
  budget: "Budget",
  timeline: "Timeline",
  contract: "Contract",
};

interface Props {
  token: string;
  own: boolean;
  sendId: string;
  theme: Theme;
  data: unknown;
  documents: { kind: DealDocKind; content: DealDoc }[];
  addons: string[];
  accepted: { at: string; name: string } | null;
  freelancer: string;
  comments: ClientComment[];
  hasContract: boolean;
  frozen: boolean;
  sha256: string | null;
  completedAt: string | null;
  depositReceivedAt: string | null;
  paymentInstructions: string;
  pdfReady: boolean;
  signatures: ShownSignature[];
}

export function DealClient(props: Props) {
  const router = useRouter();
  const base = useMemo(() => dealSchema.parse(props.data), [props.data]);
  const [picked, setPicked] = useState<string[]>(props.addons);
  const [tab, setTab] = useState<DealDocKind>(props.documents[0]?.kind ?? "budget");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const locked = props.own || props.accepted !== null || props.frozen;
  const clientSigned = props.signatures.some((x) => x.party === "client");

  // The deal as the client has it: the same items with their add-on picks, so the documents,
  // totals and payment amounts all follow a tick at once.
  const ctx = useMemo(() => {
    const deal = {
      ...base,
      items: base.items.map((i) => (i.optional ? { ...i, selected: picked.includes(i.id) } : i)),
    };
    return { deal, result: check(deal) };
  }, [base, picked]);
  const t = ctx.result.totals;
  const addOnItems = base.items.filter((i) => i.optional);
  const doc = props.documents.find((d) => d.kind === tab);

  const fail = (r: { ok: false; error: string; reload?: boolean }) => {
    setError(r.error);
    if (r.reload) router.refresh();
  };

  const toggle = (id: string) => {
    if (locked) return;
    const next = picked.includes(id) ? picked.filter((p) => p !== id) : [...picked, id];
    const before = picked;
    setPicked(next);
    setError(null);
    start(async () => {
      const r = await setAddons(props.token, props.sendId, next);
      if (!r.ok) {
        setPicked(before);
        fail(r);
      }
    });
  };

  return (
    <div className="flex flex-col gap-8">
      {props.hasContract && (
        <SignatureStatus
          token={props.token}
          freelancer={props.freelancer}
          signatures={props.signatures}
          completedAt={props.completedAt}
          sha256={props.sha256}
          pdfReady={props.pdfReady}
        />
      )}
      {props.accepted && !props.hasContract && (
        <p
          role="status"
          className="flex items-start gap-2 rounded-card border border-success/40 bg-success/10 px-4 py-3 text-body"
        >
          <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-success" aria-hidden />
          Accepted by {props.accepted.name} on {longDate(props.accepted.at)}.
        </p>
      )}
      {error && (
        <p
          role="alert"
          className="rounded-card border border-danger/40 bg-danger/10 px-4 py-3 text-body"
        >
          {error}
        </p>
      )}

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <section className="flex min-w-0 flex-col gap-3" aria-label="Documents">
          <div role="tablist" aria-label="Documents" className="flex gap-1 border-b border-border">
            {props.documents.map((d) => (
              <button
                key={d.kind}
                type="button"
                role="tab"
                id={`tab-${d.kind}`}
                aria-selected={d.kind === tab}
                aria-controls="deal-doc"
                onClick={() => {
                  setTab(d.kind);
                }}
                className={`-mb-px border-b-2 px-3 py-2 text-body ${
                  d.kind === tab
                    ? "border-accent font-medium text-text"
                    : "border-transparent text-muted hover:text-text"
                }`}
              >
                {TITLES[d.kind]}
              </button>
            ))}
          </div>
          {doc && (
            <iframe
              id="deal-doc"
              role="tabpanel"
              aria-labelledby={`tab-${doc.kind}`}
              title={TITLES[doc.kind]}
              // No scripts, no forms, no navigation: the renderer's HTML and nothing else.
              sandbox=""
              srcDoc={renderDocument(doc.content, ctx, props.theme, TITLES[doc.kind])}
              className="h-[75vh] w-full rounded-card border border-border bg-white"
            />
          )}
        </section>

        <aside className="flex flex-col gap-6">
          {addOnItems.length > 0 && (
            <section className="flex flex-col gap-2">
              <h2 className="text-body font-semibold">Add-ons</h2>
              <p className="text-small text-muted">
                {locked
                  ? props.frozen
                    ? "Fixed: this version is signed."
                    : "Chosen with the proposal."
                  : "Tick what you'd like. The totals update."}
              </p>
              <ul className="flex flex-col gap-1">
                {addOnItems.map((i) => (
                  <li key={i.id}>
                    <label className="flex items-start gap-2 rounded-input px-2 py-1.5 hover:bg-surface-2">
                      <input
                        type="checkbox"
                        className="mt-1"
                        checked={picked.includes(i.id)}
                        disabled={locked}
                        onChange={() => {
                          toggle(i.id);
                        }}
                      />
                      <span className="flex-1 text-small">{i.label}</span>
                      <span className="text-small tabular-nums text-muted">
                        {format(lineAmount(i, base.currency))}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="flex flex-col gap-1" aria-live="polite" aria-busy={pending}>
            <h2 className="mb-1 text-body font-semibold">Totals</h2>
            <Row label="Work" value={format(t.base)} />
            {t.addOns.amount > 0n && <Row label="Add-ons" value={format(t.addOns)} />}
            {t.discount.amount > 0n && <Row label="Discount" value={`−${format(t.discount)}`} />}
            {t.tax.amount > 0n && <Row label="Tax" value={format(t.tax)} />}
            <Row label="Total" value={format(t.total)} strong />
            {t.deposit.amount > 0n && <Row label="Deposit to start" value={format(t.deposit)} />}
          </section>

          <PayNow
            due={dueOnSigning(ctx.deal).amount}
            currency={base.currency}
            instructions={props.paymentInstructions}
            agreed={props.completedAt !== null || (!props.hasContract && props.accepted !== null)}
            receivedAt={props.depositReceivedAt}
            from={props.freelancer}
          />

          {props.hasContract && !props.own && !clientSigned && (
            <SignForm
              token={props.token}
              sendId={props.sendId}
              freelancer={props.freelancer}
              total={format(t.total)}
              addons={picked}
              frozen={props.frozen}
              freelancerSigned={props.signatures.some((x) => x.party === "freelancer")}
              onDone={() => {
                setError(null);
                router.refresh();
              }}
              onError={fail}
            />
          )}
          {!props.hasContract && !props.own && !props.accepted && (
            <AcceptForm
              disabled={pending}
              freelancer={props.freelancer}
              total={format(t.total)}
              onAccept={async (name) => {
                setError(null);
                const r = await acceptDeal(props.token, props.sendId, name, picked);
                if (r.ok) router.refresh();
                else fail(r);
                return r.ok;
              }}
            />
          )}
        </aside>
      </div>

      <Comments
        own={props.own}
        comments={props.comments}
        current={tab}
        onSend={async (name, body, kind) => {
          setError(null);
          const r = await addComment(props.token, props.sendId, kind, name, body);
          if (r.ok) router.refresh();
          else fail(r);
          return r.ok;
        }}
      />
    </div>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <p
      className={`flex justify-between gap-3 text-small ${
        strong ? "border-t border-border pt-1.5 text-body font-semibold" : "text-muted"
      }`}
    >
      <span>{label}</span>
      <span className="tabular-nums text-text">{value}</span>
    </p>
  );
}

function AcceptForm({
  disabled,
  freelancer,
  total,
  onAccept,
}: {
  disabled: boolean;
  freelancer: string;
  total: string;
  onAccept: (name: string) => Promise<boolean>;
}) {
  const [name, setName] = useState("");
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="flex flex-col gap-2 rounded-card border border-border bg-surface p-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim() || !agree) return;
        setBusy(true);
        void onAccept(name).finally(() => {
          setBusy(false);
        });
      }}
    >
      <h2 className="text-body font-semibold">Accept this proposal</h2>
      <label className="flex flex-col gap-1 text-small">
        Your full name
        <input
          value={name}
          maxLength={120}
          autoComplete="name"
          onChange={(e) => {
            setName(e.target.value);
          }}
          className="h-9 rounded-input border border-border bg-surface px-2 text-body"
        />
      </label>
      <label className="flex items-start gap-2 text-small">
        <input
          type="checkbox"
          className="mt-1"
          checked={agree}
          onChange={(e) => {
            setAgree(e.target.checked);
          }}
        />
        <span>
          I accept the proposal from {freelancer} for {total}, with the add-ons ticked above.
        </span>
      </label>
      <Button type="submit" variant="primary" disabled={disabled || busy || !name.trim() || !agree}>
        {busy ? "Accepting…" : "Accept"}
      </Button>
      <p className="text-caption text-muted">
        This records your acceptance. A signed contract, if needed, comes separately.
      </p>
    </form>
  );
}

function Comments({
  own,
  comments,
  current,
  onSend,
}: {
  own: boolean;
  comments: ClientComment[];
  current: DealDocKind;
  onSend: (name: string, body: string, kind: DealDocKind | null) => Promise<boolean>;
}) {
  const [name, setName] = useState("");
  const [body, setBody] = useState("");
  const [onDoc, setOnDoc] = useState(true);
  const [busy, setBusy] = useState(false);
  return (
    <section className="flex flex-col gap-3" aria-label="Comments">
      <h2 className="flex items-center gap-2 text-title font-semibold">
        <MessageSquare size={18} aria-hidden /> Comments
      </h2>
      {comments.length === 0 ? (
        <p className="text-small text-muted">No comments yet.</p>
      ) : (
        <ol className="flex flex-col gap-2">
          {comments.map((c) => (
            <li key={c.id} className="rounded-card border border-border bg-surface px-4 py-3">
              <p className="text-caption text-muted">
                {c.authorName} · {longDate(c.createdAt)}
                {c.docKind ? ` · ${TITLES[c.docKind]}` : ""}
                {c.resolved ? " · Resolved" : ""}
              </p>
              <p className="mt-1 whitespace-pre-wrap text-body">{c.body}</p>
            </li>
          ))}
        </ol>
      )}
      {!own && (
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim() || !body.trim()) return;
            setBusy(true);
            void onSend(name, body, onDoc ? current : null)
              .then((ok) => {
                if (ok) setBody("");
              })
              .finally(() => {
                setBusy(false);
              });
          }}
        >
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              aria-label="Your name"
              placeholder="Your name"
              value={name}
              maxLength={120}
              autoComplete="name"
              onChange={(e) => {
                setName(e.target.value);
              }}
              className="h-9 rounded-input border border-border bg-surface px-2 text-body sm:w-56"
            />
            <label className="flex items-center gap-2 text-small text-muted">
              <input
                type="checkbox"
                checked={onDoc}
                onChange={(e) => {
                  setOnDoc(e.target.checked);
                }}
              />
              About the {TITLES[current].toLowerCase()}
            </label>
          </div>
          <textarea
            aria-label="Comment"
            placeholder="A question or a change you'd like"
            value={body}
            maxLength={2000}
            rows={3}
            onChange={(e) => {
              setBody(e.target.value);
            }}
            className="rounded-input border border-border bg-surface px-2 py-1.5 text-body"
          />
          <Button
            type="submit"
            className="self-start"
            disabled={busy || !name.trim() || !body.trim()}
          >
            {busy ? "Sending…" : "Comment"}
          </Button>
        </form>
      )}
    </section>
  );
}

const LINK = /(https:\/\/[^\s<>"]+)/;

/** Text with https links made clickable; everything else stays plain text. */
function Linked({ text }: { text: string }) {
  return (
    <>
      {text.split(LINK).map((part, i) =>
        i % 2 === 1 ? (
          <a
            key={i}
            href={part}
            target="_blank"
            rel="noopener noreferrer nofollow"
            className="break-all text-accent underline underline-offset-2"
          >
            {part}
          </a>
        ) : (
          part
        ),
      )}
    </>
  );
}

/** What is due on signing and how to pay it, then "received" once the freelancer marks it. */
function PayNow({
  due,
  currency,
  instructions,
  agreed,
  receivedAt,
  from,
}: {
  due: bigint;
  currency: Currency;
  instructions: string;
  agreed: boolean;
  receivedAt: string | null;
  from: string;
}) {
  if (due <= 0n && !receivedAt) return null;
  const amount = format({ amount: due, currency });
  return (
    <section aria-label="Deposit" className="flex flex-col gap-1">
      <h2 className="mb-1 text-body font-semibold">Deposit</h2>
      {receivedAt ? (
        <p className="flex items-start gap-2 text-small">
          <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-success" aria-hidden />
          {amount} received on {longDate(receivedAt)}. Thank you.
        </p>
      ) : (
        <>
          <Row label={agreed ? "Due now" : "Due on signing"} value={amount} strong={agreed} />
          {instructions.trim() ? (
            <p className="whitespace-pre-wrap rounded-input bg-surface-2 px-3 py-2 text-small">
              <Linked text={instructions.trim()} />
            </p>
          ) : (
            <p className="text-caption text-muted">{from} will tell you how to pay.</p>
          )}
        </>
      )}
    </section>
  );
}
