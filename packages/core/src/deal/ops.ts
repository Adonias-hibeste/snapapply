/**
 * Changes to a deal pack as data (ARCHITECTURE "Edit operations"). The AI answers with these,
 * never with a new deal or new documents: code checks every target, applies them to a copy,
 * describes each one for the review screen and flags the ones that weaken the user's position.
 * Nothing is applied until the user accepts it.
 *
 * Amounts and percentages arrive as plain numbers in major units ("500" means $500, "30" means
 * 30%), because models get cents and basis points wrong. They are converted here, once.
 */
import { z } from "zod";
import type { NewId } from "../documents.js";
import { CLAUSES, clausesIn, toggleClause } from "./contract.js";
import type { Deal, LineItem, Milestone, PaymentStep } from "./deal.js";
import {
  CLAUSE_KEYS,
  DATA_BLOCKS,
  VARIABLE_KEYS,
  type ClauseBlock,
  type ClauseKey,
  type DataBlockKey,
  type DealDoc,
  type DealInline,
  type FlowBlock,
  type VariableKey,
} from "./document.js";
import { format, FULL_BP } from "./money.js";
import { removeItem, removeMilestone } from "./edits.js";
import { totals } from "./pricing.js";

export const DEAL_DOC_KINDS = ["budget", "timeline", "contract"] as const;
export type DealDocKind = (typeof DEAL_DOC_KINDS)[number];

const id = z.string().min(1).max(64);
const label = z.string().trim().min(1).max(200);
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
/** Major units, at most two decimals once rounded. */
const amount = z.number().min(0).max(100_000_000);
const percent = z.number().min(0).max(100);
/** Why the change was made, shown next to it. */
const reason = z.string().max(300).nullable();
const days = z.number().int().min(0).max(3650);

export const dealOpSchema = z.discriminatedUnion("op", [
  z.object({
    op: z.literal("add_item"),
    id,
    label,
    quantity: z.number().min(0).max(1_000_000),
    unitPrice: amount,
    optional: z.boolean(),
    reason,
  }),
  z.object({
    op: z.literal("update_item"),
    id,
    label: label.nullable(),
    quantity: z.number().min(0).max(1_000_000).nullable(),
    unitPrice: amount.nullable(),
    reason,
  }),
  z.object({ op: z.literal("remove_item"), id, reason }),
  z.object({
    op: z.literal("add_milestone"),
    id,
    title: label,
    durationDays: days.min(1),
    reviewDays: z.number().int().min(0).max(365),
    /** The milestone it follows; null for after the last one. */
    after: id.nullable(),
    reason,
  }),
  z.object({
    op: z.literal("update_milestone"),
    id,
    title: label.nullable(),
    durationDays: days.min(1).nullable(),
    reviewDays: z.number().int().min(0).max(365).nullable(),
    reason,
  }),
  z.object({ op: z.literal("remove_milestone"), id, reason }),
  z.object({
    op: z.literal("set_schedule"),
    steps: z
      .array(
        z.object({
          label,
          percent,
          due: z.enum(["signing", "milestone", "date"]),
          milestoneId: id.nullable(),
          date: isoDate.nullable(),
        }),
      )
      .min(1)
      .max(24),
    reason,
  }),
  z.object({ op: z.literal("set_deposit"), percent: percent.nullable(), reason }),
  z.object({ op: z.literal("set_discount"), percent: percent.nullable(), reason }),
  z.object({ op: z.literal("set_deadline"), date: isoDate.nullable(), reason }),
  z.object({
    op: z.literal("set_terms"),
    paymentDays: z.number().int().min(0).max(365).nullable(),
    revisionRounds: z.number().int().min(0).max(20).nullable(),
    noticeDays: z.number().int().min(0).max(365).nullable(),
    confidentialityYears: z.number().int().min(1).max(20).nullable(),
    hourlyRate: amount.nullable(),
    retainerHours: z.number().int().min(1).max(744).nullable(),
    governingLaw: z.string().trim().min(1).max(200).nullable(),
    reason,
  }),
  z.object({ op: z.literal("toggle_clause"), key: z.enum(CLAUSE_KEYS), on: z.boolean(), reason }),
  z.object({
    op: z.literal("edit_clause"),
    key: z.enum(CLAUSE_KEYS),
    /** Paragraphs split by blank lines, "- " bullets, {{key}} for values, {{table:key}}. */
    text: z.string().trim().min(1).max(6000),
    reason,
  }),
  z.object({
    op: z.literal("replace_text"),
    doc: z.enum(DEAL_DOC_KINDS),
    blockId: id,
    text: z.string().trim().min(1).max(4000),
    reason,
  }),
]);
export type DealOp = z.infer<typeof dealOpSchema>;

export interface DealState {
  deal: Deal;
  docs: Partial<Record<DealDocKind, DealDoc>>;
}

export type ChangeArea = "prices" | "payments" | "timeline" | "terms" | "contract" | "text";

/** One change as the review screen shows it. */
export interface DealChange {
  /** Where the operation sat in the list it came from. */
  index: number;
  area: ChangeArea;
  title: string;
  before: string;
  after: string;
  /** Contract changes always need the user to look before they are applied. */
  review: boolean;
  /** Set when the change gives away protection or money: why, in a few words. */
  weakens: string | null;
  reason: string | null;
}

export interface Applied {
  state: DealState;
  changes: DealChange[];
  skipped: { index: number; reason: string }[];
}

class Skip extends Error {}

const toMinor = (major: number): bigint => BigInt(Math.round(major * 100));
const toBp = (pct: number): number => Math.min(FULL_BP, Math.round(pct * 100));
const toMilli = (qty: number): number => Math.round(qty * 1000);
const pct = (bp: number): string => `${String(bp / 100)}%`;
const count = (n: number, one: string, many: string) => `${String(n)} ${n === 1 ? one : many}`;

/** Clauses that protect the user: turning one off or rewriting it is flagged. */
const PROTECTIVE: Partial<Record<ClauseKey, string>> = {
  payment: "Removes the payment terms",
  late_payment: "Removes the late payment protection",
  revisions: "Removes the limit on rounds of changes",
  change_requests: "Removes paid change requests",
  ownership: "Removes the rule that ownership passes only on payment",
  liability: "Removes your liability cap",
  warranty: "Removes the limit on your warranty",
  termination: "Removes payment for work done if the client ends early",
  client_duties: "Removes the client's duties and the delay rule",
  confidentiality: "Removes confidentiality",
  nda_exclusions: "Removes the exclusions from confidentiality",
  nda_required: "Removes the rule for disclosures the law requires",
  nda_term: "Removes the end date of the duty",
};

// Text with {{key}} values, used by edit_clause and replace_text.
const VARIABLE_SET = new Set<string>(VARIABLE_KEYS);
const TABLE_SET = new Set<string>(DATA_BLOCKS);

function inlineFrom(text: string): DealInline[] {
  const out: DealInline[] = [];
  for (const part of text.split(/(\{\{[^}]{1,60}\}\})/)) {
    if (!part) continue;
    const m = /^\{\{\s*([\w.]+)\s*\}\}$/.exec(part);
    if (m?.[1] && VARIABLE_SET.has(m[1])) {
      out.push({ type: "variable", attrs: { key: m[1] as VariableKey } });
    } else if (m) {
      throw new Skip(`It uses a value that doesn't exist: ${part}`);
    } else {
      // Line breaks inside a paragraph stay line breaks.
      part.split("\n").forEach((line, i) => {
        if (i > 0) out.push({ type: "hardBreak" });
        if (line) out.push({ type: "text", text: line });
      });
    }
  }
  return out;
}

/** Paragraphs, "- " bullet lists and {{table:key}} lines as document blocks. */
export function blocksFromText(text: string, newId: NewId): FlowBlock[] {
  const blocks: FlowBlock[] = [];
  for (const chunk of text.replace(/\r/g, "").split(/\n\s*\n/)) {
    const para = chunk.trim();
    if (!para) continue;
    const table = /^\{\{\s*table:\s*(\w+)\s*\}\}$/.exec(para);
    if (table?.[1]) {
      if (!TABLE_SET.has(table[1])) throw new Skip(`It uses a table that doesn't exist.`);
      blocks.push({ type: "dataBlock", attrs: { id: newId(), key: table[1] as DataBlockKey } });
      continue;
    }
    const lines = para.split("\n");
    if (lines.every((l) => /^\s*[-*•]\s+/.test(l))) {
      blocks.push({
        type: "bulletList",
        attrs: { id: newId() },
        content: lines.map((l) => ({
          type: "listItem",
          attrs: { id: newId() },
          content: [
            {
              type: "paragraph",
              attrs: { id: newId() },
              content: inlineFrom(l.replace(/^\s*[-*•]\s+/, "")),
            },
          ],
        })),
      });
    } else {
      blocks.push({ type: "paragraph", attrs: { id: newId() }, content: inlineFrom(para) });
    }
  }
  return blocks;
}

/** Text with {{key}} for values, so the model sees and writes the same form. */
export function inlineText(nodes: DealInline[] | undefined): string {
  return (nodes ?? [])
    .map((n) => (n.type === "text" ? n.text : n.type === "hardBreak" ? "\n" : `{{${n.attrs.key}}}`))
    .join("");
}

/** A clause's body (without its heading) in the same text form. */
export function clauseText(clause: ClauseBlock): string {
  return clause.content
    .filter((b, i) => !(i === 0 && b.type === "heading"))
    .map((b) => {
      if (b.type === "dataBlock") return `{{table:${b.attrs.key}}}`;
      if (b.type === "paragraph" || b.type === "heading") return inlineText(b.content);
      return b.content
        .map((item) => `- ${item.content.map((p) => inlineText(p.content)).join(" ")}`)
        .join("\n");
    })
    .join("\n\n");
}

const findClause = (doc: DealDoc | undefined, key: ClauseKey) =>
  doc?.content.find((b): b is ClauseBlock => b.type === "clause" && b.attrs.key === key);

const itemText = (i: LineItem, currency: Deal["currency"]) =>
  `${i.label}${i.optional ? " (add-on)" : ""} · ${String(i.quantityMilli / 1000)} × ${format({ amount: i.unitPrice, currency })}`;
const milestoneText = (m: Milestone) =>
  `${m.title} · ${count(m.durationDays, "day", "days")}, ${count(m.reviewDays, "review day", "review days")}`;
function scheduleText(deal: Deal): string {
  if (!deal.schedule.length) return "No payments";
  const title = (mid: string) => deal.milestones.find((m) => m.id === mid)?.title ?? "a milestone";
  return deal.schedule
    .map(
      (p) =>
        `${pct(p.bp)} ${
          p.due.kind === "on_signing"
            ? "on signing"
            : p.due.kind === "on_date"
              ? `on ${p.due.date}`
              : `at ${title(p.due.milestoneId)}`
        }`,
    )
    .join(", ");
}
const upfrontBp = (deal: Deal) =>
  deal.schedule.filter((p) => p.due.kind === "on_signing").reduce((s, p) => s + p.bp, 0);
const adjText = (a: Deal["deposit"], currency: Deal["currency"]) =>
  !a ? "None" : a.kind === "percent" ? pct(a.bp) : format({ amount: a.amount, currency });
const LOWER = "Lowers the price";
/** Whether the client would pay less in total, or less as a deposit. */
const cheaper = (a: Deal, b: Deal) => totals(b).total.amount < totals(a).total.amount;
const smallerDeposit = (a: Deal, b: Deal) => totals(b).deposit.amount < totals(a).deposit.amount;

type Out = Omit<DealChange, "index" | "reason">;

/** Applies one operation; throws Skip with a reason the user can read when it can't. */
function applyOne(state: DealState, op: DealOp, newId: NewId): { state: DealState; out: Out } {
  const { deal } = state;
  const cur = deal.currency;
  const withDeal = (next: Deal) => ({ ...state, deal: next });
  const item = (iid: string) => {
    const found = deal.items.find((i) => i.id === iid);
    if (!found) throw new Skip("That price row no longer exists.");
    return found;
  };
  const milestone = (mid: string) => {
    const found = deal.milestones.find((m) => m.id === mid);
    if (!found) throw new Skip("That milestone no longer exists.");
    return found;
  };
  const usedIds = () =>
    new Set([...deal.items, ...deal.milestones, ...deal.schedule].map((x) => x.id));

  switch (op.op) {
    case "add_item": {
      const row: LineItem = {
        id: usedIds().has(op.id) ? newId() : op.id,
        label: op.label,
        quantityMilli: toMilli(op.quantity),
        unitPrice: toMinor(op.unitPrice),
        optional: op.optional,
        selected: !op.optional,
      };
      return {
        state: withDeal({ ...deal, items: [...deal.items, row] }),
        out: {
          area: "prices",
          title: op.optional ? "Add an add-on" : "Add a price row",
          before: "",
          after: itemText(row, cur),
          review: false,
          weakens: null,
        },
      };
    }
    case "update_item": {
      const before = item(op.id);
      const after: LineItem = {
        ...before,
        ...(op.label !== null && { label: op.label }),
        ...(op.quantity !== null && { quantityMilli: toMilli(op.quantity) }),
        ...(op.unitPrice !== null && { unitPrice: toMinor(op.unitPrice) }),
      };
      const next = { ...deal, items: deal.items.map((i) => (i.id === op.id ? after : i)) };
      return {
        state: withDeal(next),
        out: {
          area: "prices",
          title: `Change "${before.label}"`,
          before: itemText(before, cur),
          after: itemText(after, cur),
          review: false,
          weakens: cheaper(deal, next) ? LOWER : null,
        },
      };
    }
    case "remove_item": {
      const before = item(op.id);
      return {
        state: withDeal(removeItem(deal, op.id)),
        out: {
          area: "prices",
          title: `Remove "${before.label}"`,
          before: itemText(before, cur),
          after: "",
          review: false,
          weakens: cheaper(deal, removeItem(deal, op.id)) ? LOWER : null,
        },
      };
    }
    case "add_milestone": {
      if (op.after !== null) milestone(op.after);
      const at =
        op.after === null
          ? deal.milestones.length
          : deal.milestones.findIndex((m) => m.id === op.after) + 1;
      const prev = op.after ?? deal.milestones.at(-1)?.id;
      const row: Milestone = {
        id: usedIds().has(op.id) ? newId() : op.id,
        title: op.title,
        durationDays: op.durationDays,
        reviewDays: op.reviewDays,
        lagDays: 0,
        dependsOn: prev ? [prev] : [],
      };
      // What followed `after` now follows the new milestone, so it slots in between.
      const milestones = deal.milestones.map((m) =>
        op.after !== null && m.dependsOn.includes(op.after)
          ? { ...m, dependsOn: m.dependsOn.map((d) => (d === op.after ? row.id : d)) }
          : m,
      );
      milestones.splice(at, 0, row);
      return {
        state: withDeal({ ...deal, milestones }),
        out: {
          area: "timeline",
          title: "Add a milestone",
          before: "",
          after: milestoneText(row),
          review: false,
          weakens: null,
        },
      };
    }
    case "update_milestone": {
      const before = milestone(op.id);
      const after: Milestone = {
        ...before,
        ...(op.title !== null && { title: op.title }),
        ...(op.durationDays !== null && { durationDays: op.durationDays }),
        ...(op.reviewDays !== null && { reviewDays: op.reviewDays }),
      };
      return {
        state: withDeal({
          ...deal,
          milestones: deal.milestones.map((m) => (m.id === op.id ? after : m)),
        }),
        out: {
          area: "timeline",
          title: `Change "${before.title}"`,
          before: milestoneText(before),
          after: milestoneText(after),
          review: false,
          weakens: null,
        },
      };
    }
    case "remove_milestone": {
      const before = milestone(op.id);
      return {
        state: withDeal(removeMilestone(deal, op.id)),
        out: {
          area: "timeline",
          title: `Remove "${before.title}"`,
          before: milestoneText(before),
          after: "",
          review: false,
          weakens: null,
        },
      };
    }
    case "set_schedule": {
      const ids = new Set(deal.milestones.map((m) => m.id));
      const steps: PaymentStep[] = op.steps.map((s) => {
        if (s.due === "milestone") {
          if (!s.milestoneId || !ids.has(s.milestoneId))
            throw new Skip("A payment is due on a milestone that doesn't exist.");
          return {
            id: newId(),
            label: s.label,
            bp: toBp(s.percent),
            due: { kind: "on_milestone", milestoneId: s.milestoneId },
          };
        }
        if (s.due === "date") {
          if (!s.date) throw new Skip("A payment is due on a date that isn't given.");
          return {
            id: newId(),
            label: s.label,
            bp: toBp(s.percent),
            due: { kind: "on_date", date: s.date },
          };
        }
        return { id: newId(), label: s.label, bp: toBp(s.percent), due: { kind: "on_signing" } };
      });
      const total = steps.reduce((s, p) => s + p.bp, 0);
      if (total !== FULL_BP) throw new Skip(`The payments add up to ${pct(total)}, not 100%.`);
      const next = { ...deal, schedule: steps };
      return {
        state: withDeal(next),
        out: {
          area: "payments",
          title: "Change the payment schedule",
          before: scheduleText(deal),
          after: scheduleText(next),
          review: false,
          weakens: upfrontBp(next) < upfrontBp(deal) ? "Less is paid up front" : null,
        },
      };
    }
    case "set_deposit": {
      const next: Deal = {
        ...deal,
        deposit:
          op.percent === null || op.percent === 0
            ? null
            : { kind: "percent", bp: toBp(op.percent) },
      };
      return {
        state: withDeal(next),
        out: {
          area: "payments",
          title: "Change the deposit",
          before: adjText(deal.deposit, cur),
          after: adjText(next.deposit, cur),
          review: false,
          weakens:
            next.deposit === null && deal.deposit
              ? "Removes the deposit"
              : smallerDeposit(deal, next)
                ? "Lowers the deposit"
                : null,
        },
      };
    }
    case "set_discount": {
      const next: Deal = {
        ...deal,
        discount:
          op.percent === null || op.percent === 0
            ? null
            : { kind: "percent", bp: toBp(op.percent) },
      };
      return {
        state: withDeal(next),
        out: {
          area: "prices",
          title: "Change the discount",
          before: adjText(deal.discount, cur),
          after: adjText(next.discount, cur),
          review: false,
          weakens: cheaper(deal, next) ? LOWER : null,
        },
      };
    }
    case "set_deadline": {
      if (op.date !== null && op.date < deal.startDate)
        throw new Skip("The deadline would be before the start.");
      return {
        state: withDeal({ ...deal, deadline: op.date }),
        out: {
          area: "timeline",
          title: "Change the deadline",
          before: deal.deadline ?? "None",
          after: op.date ?? "None",
          review: false,
          weakens: null,
        },
      };
    }
    case "set_terms": {
      const t = deal.terms;
      const next = {
        ...t,
        ...(op.paymentDays !== null && { paymentDays: op.paymentDays }),
        ...(op.revisionRounds !== null && { revisionRounds: op.revisionRounds }),
        ...(op.noticeDays !== null && { noticeDays: op.noticeDays }),
        ...(op.confidentialityYears !== null && { confidentialityYears: op.confidentialityYears }),
        ...(op.hourlyRate !== null && { hourlyRate: toMinor(op.hourlyRate) }),
        ...(op.retainerHours !== null && { retainerHours: op.retainerHours }),
        ...(op.governingLaw !== null && { governingLaw: op.governingLaw }),
      };
      const lines = (x: typeof t) =>
        [
          `Pay within ${count(x.paymentDays, "day", "days")}`,
          count(x.revisionRounds, "round of changes", "rounds of changes"),
          `${count(x.noticeDays, "day", "days")} notice`,
          `Confidential for ${count(x.confidentialityYears, "year", "years")}`,
          x.hourlyRate !== null && `${format({ amount: x.hourlyRate, currency: cur })} an hour`,
          x.retainerHours !== null && `${String(x.retainerHours)} hours a month`,
          x.governingLaw && `Law of ${x.governingLaw}`,
        ].filter((s): s is string => Boolean(s));
      const before = lines(t);
      const after = lines(next);
      const weak = [
        next.paymentDays > t.paymentDays && "The client pays later",
        next.revisionRounds > t.revisionRounds && "More free rounds of changes",
        t.hourlyRate !== null &&
          next.hourlyRate !== null &&
          next.hourlyRate < t.hourlyRate &&
          "Lowers your rate",
      ].filter((s): s is string => Boolean(s));
      return {
        state: withDeal({ ...deal, terms: next }),
        out: {
          area: "terms",
          title: "Change the contract terms",
          // Only the lines that change, so the review is short.
          before: before.filter((l) => !after.includes(l)).join("\n"),
          after: after.filter((l) => !before.includes(l)).join("\n"),
          review: true,
          weakens: weak.length ? weak.join("; ") : null,
        },
      };
    }
    case "toggle_clause": {
      const doc = state.docs.contract;
      if (!doc) throw new Skip("There is no contract yet.");
      if (clausesIn(doc).has(op.key) === op.on) throw new Skip("That clause is already like this.");
      const title = CLAUSES[op.key].title;
      return {
        state: {
          ...state,
          docs: { ...state.docs, contract: toggleClause(doc, op.key, op.on, newId) },
        },
        out: {
          area: "contract",
          title: `${op.on ? "Add" : "Remove"} the "${title}" clause`,
          before: op.on ? "" : clauseText(findClause(doc, op.key) as ClauseBlock),
          after: op.on
            ? clauseText(
                findClause(
                  toggleClause(doc, op.key, true, () => "x"),
                  op.key,
                ) as ClauseBlock,
              )
            : "",
          review: true,
          weakens: op.on ? null : (PROTECTIVE[op.key] ?? null),
        },
      };
    }
    case "edit_clause": {
      const doc = state.docs.contract;
      const found = findClause(doc, op.key);
      if (!doc || !found) throw new Skip("That clause isn't in the contract.");
      const heading = found.content[0]?.type === "heading" ? [found.content[0]] : [];
      const body = blocksFromText(op.text, newId);
      if (!body.length) throw new Skip("The new text is empty.");
      // A table the clause showed stays, at the end, unless the new text places it.
      const tables = found.content.filter(
        (b) =>
          b.type === "dataBlock" &&
          !body.some((n) => n.type === "dataBlock" && n.attrs.key === b.attrs.key),
      );
      const next: ClauseBlock = { ...found, content: [...heading, ...body, ...tables] };
      const before = clauseText(found);
      const after = clauseText(next);
      if (before === after) throw new Skip("The text is the same.");
      return {
        state: {
          ...state,
          docs: {
            ...state.docs,
            contract: { ...doc, content: doc.content.map((b) => (b === found ? next : b)) },
          },
        },
        out: {
          area: "contract",
          title: `Rewrite the "${CLAUSES[op.key].title}" clause`,
          before,
          after,
          review: true,
          weakens: PROTECTIVE[op.key] ? "Changes a clause that protects you" : null,
        },
      };
    }
    case "replace_text": {
      const doc = state.docs[op.doc];
      if (!doc) throw new Skip("That document doesn't exist yet.");
      const target = (b: FlowBlock) =>
        (b.type === "paragraph" || b.type === "heading") && b.attrs.id === op.blockId;
      const old = doc.content.flatMap((b) => (b.type === "clause" ? b.content : [b])).find(target);
      if (!old || (old.type !== "paragraph" && old.type !== "heading"))
        throw new Skip("That paragraph no longer exists.");
      const before = inlineText(old.content);
      const content = inlineFrom(op.text.replace(/\n{2,}/g, "\n"));
      const swap = (b: FlowBlock): FlowBlock => (target(b) ? ({ ...b, content } as FlowBlock) : b);
      const next: DealDoc = {
        ...doc,
        content: doc.content.map((b) =>
          b.type === "clause"
            ? { ...b, content: b.content.map(swap) }
            : (swap(b) as DealDoc["content"][number]),
        ),
      };
      const inClause = doc.content.find(
        (b): b is ClauseBlock =>
          b.type === "clause" && b.content.some((x) => x.attrs.id === op.blockId),
      );
      return {
        state: { ...state, docs: { ...state.docs, [op.doc]: next } },
        out: {
          area: op.doc === "contract" ? "contract" : "text",
          title: `Rewrite a paragraph in the ${op.doc}`,
          before,
          after: inlineText(content),
          review: op.doc === "contract",
          weakens:
            inClause && PROTECTIVE[inClause.attrs.key]
              ? "Changes a clause that protects you"
              : null,
        },
      };
    }
  }
}

/**
 * Applies operations in order to a copy of the state. An operation whose target is gone is
 * skipped with a reason; the rest still apply. The caller runs the checker on the result.
 */
export function applyOps(state: DealState, ops: DealOp[], newId: NewId): Applied {
  let current = state;
  const changes: DealChange[] = [];
  const skipped: Applied["skipped"] = [];
  ops.forEach((op, index) => {
    try {
      const r = applyOne(current, op, newId);
      current = r.state;
      changes.push({ ...r.out, index, reason: op.reason?.trim() || null });
    } catch (e) {
      if (!(e instanceof Skip)) throw e;
      skipped.push({ index, reason: e.message });
    }
  });
  // "Lowers the price" is about what the client pays in the end: a row replaced by others that
  // cost as much or more (a redraft) doesn't lower it.
  const final = cheaper(state.deal, current.deal);
  return {
    state: current,
    changes: final
      ? changes
      : changes.map((c) => (c.weakens === LOWER ? { ...c, weakens: null } : c)),
    skipped,
  };
}
