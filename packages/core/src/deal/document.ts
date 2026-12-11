/**
 * Deal pack documents (budget, timeline, contract) as ProseMirror JSON. Values are
 * never typed into the text: a `variable` node names a value ("deal.total") and a `dataBlock`
 * names a table ("budget_table"), both filled from the deal when shown. So a changed price or
 * date changes every document at once.
 */
import { z } from "zod";
import type { NewId } from "../documents.js";
import type { CheckResult } from "./checker.js";
import type { Deal } from "./deal.js";
import { format, type Money } from "./money.js";

const blockId = z.string().min(1).max(64);
const text = z.object({
  type: z.literal("text"),
  text: z.string().min(1).max(20_000),
  marks: z
    .array(z.object({ type: z.enum(["bold", "italic"]) }))
    .max(2)
    .optional(),
});

export const VARIABLE_KEYS = [
  "client.name",
  "client.company",
  "deal.subtotal",
  "deal.discount",
  "deal.tax",
  "deal.total",
  "deal.deposit",
  "deal.deposit_percent",
  "deal.balance",
  "project.start",
  "project.end",
  "project.deadline",
  "project.milestones",
  "provider.name",
  "terms.governing_law",
  "terms.payment_days",
  "terms.revision_rounds",
  "terms.notice_days",
  "terms.hourly_rate",
  "terms.retainer_hours",
  "terms.confidentiality_years",
] as const;
export type VariableKey = (typeof VARIABLE_KEYS)[number];

export const DATA_BLOCKS = ["budget_table", "payment_schedule", "timeline_table"] as const;
export type DataBlockKey = (typeof DATA_BLOCKS)[number];

/** Contract clauses, in the order they sit in a contract. The text is in contract.ts. */
export const CLAUSE_KEYS = [
  "parties",
  "nda_parties",
  "nda_purpose",
  "nda_definition",
  "nda_exclusions",
  "nda_duties",
  "nda_required",
  "nda_term",
  "nda_return",
  "scope",
  "milestones",
  "payment",
  "hourly",
  "retainer",
  "late_payment",
  "client_duties",
  "revisions",
  "change_requests",
  "ownership",
  "portfolio",
  "confidentiality",
  "independent",
  "non_solicit",
  "warranty",
  "liability",
  "termination",
  "governing_law",
  "entire",
  "signatures",
] as const;
export type ClauseKey = (typeof CLAUSE_KEYS)[number];

const variable = z.object({
  type: z.literal("variable"),
  attrs: z.object({ key: z.enum(VARIABLE_KEYS) }),
});
const inline = z.union([text, z.object({ type: z.literal("hardBreak") }), variable]);
const paragraph = z.object({
  type: z.literal("paragraph"),
  attrs: z.object({ id: blockId }),
  content: z.array(inline).max(2000).optional(),
});
const heading = z.object({
  type: z.literal("heading"),
  attrs: z.object({ id: blockId, level: z.union([z.literal(1), z.literal(2), z.literal(3)]) }),
  content: z.array(inline).max(200).optional(),
});
const listItem = z.object({
  type: z.literal("listItem"),
  attrs: z.object({ id: blockId }),
  content: z.array(paragraph).min(1).max(20),
});
const list = z.object({
  type: z.enum(["bulletList", "orderedList"]),
  attrs: z.object({ id: blockId, start: z.number().int().min(0).max(10_000).optional() }),
  content: z.array(listItem).min(1).max(200),
});
const dataBlock = z.object({
  type: z.literal("dataBlock"),
  attrs: z.object({ id: blockId, key: z.enum(DATA_BLOCKS) }),
});

const flowBlock = z.union([paragraph, heading, list, dataBlock]);
/** A contract clause from the library: its own text, which the user may edit, under one key. */
const clause = z.object({
  type: z.literal("clause"),
  attrs: z.object({ id: blockId, key: z.enum(CLAUSE_KEYS) }),
  content: z.array(flowBlock).min(1).max(100),
});

export const dealDocSchema = z.object({
  type: z.literal("doc"),
  content: z.array(z.union([paragraph, heading, list, dataBlock, clause])).max(500),
});
export type DealDoc = z.infer<typeof dealDocSchema>;
export type DealBlock = DealDoc["content"][number];
export type FlowBlock = z.infer<typeof flowBlock>;
export type ClauseBlock = z.infer<typeof clause>;
export type DealInline = z.infer<typeof inline>;

/** What a document needs to fill its values. */
export interface Context {
  deal: Deal;
  result: CheckResult;
}

/** Labels for the insert menu and for "[ADD: …]" when a value is missing. */
export const VARIABLE_LABELS: Record<VariableKey, string> = {
  "client.name": "Client name",
  "client.company": "Client company",
  "deal.subtotal": "Subtotal",
  "deal.discount": "Discount",
  "deal.tax": "Tax",
  "deal.total": "Total",
  "deal.deposit": "Deposit",
  "deal.deposit_percent": "Deposit (%)",
  "deal.balance": "Balance after deposit",
  "project.start": "Start date",
  "project.end": "End date",
  "project.deadline": "Deadline",
  "project.milestones": "Number of milestones",
  "provider.name": "Your name",
  "terms.governing_law": "Governing law",
  "terms.payment_days": "Days to pay",
  "terms.revision_rounds": "Rounds of changes",
  "terms.notice_days": "Notice period",
  "terms.hourly_rate": "Hourly rate",
  "terms.retainer_hours": "Hours each month",
  "terms.confidentiality_years": "Years kept confidential",
};

export const DATA_BLOCK_LABELS: Record<DataBlockKey, string> = {
  budget_table: "Price table",
  payment_schedule: "Payment schedule",
  timeline_table: "Milestones and dates",
};

/** "4 Jan 2027", the same everywhere (UTC, so no day shifts by time zone). */
export const longDay = (iso: string): string =>
  new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${iso}T00:00:00Z`));

const nonEmpty = (s: string | null | undefined): string | null => (s?.trim() ? s.trim() : null);
const money = (m: Money): string => format(m);
const count = (n: number, one: string, many: string): string =>
  `${String(n)} ${n === 1 ? one : many}`;

/** A variable's text, or null when the deal doesn't have it yet (shown as "[ADD: …]"). */
export function resolve(key: VariableKey, { deal, result }: Context): string | null {
  const t = result.totals;
  const datesOk = !result.issues.some(
    (i) => i.code === "dependency_cycle" || i.code === "unknown_dependency",
  );
  switch (key) {
    case "client.name":
      return nonEmpty(deal.client.name);
    case "client.company":
      return nonEmpty(deal.client.company);
    case "deal.subtotal":
      return money(t.subtotal);
    case "deal.discount":
      return money(t.discount);
    case "deal.tax":
      return money(t.tax);
    case "deal.total":
      return money(t.total);
    case "deal.deposit":
      return money(t.deposit);
    case "deal.deposit_percent":
      if (t.total.amount === 0n) return null;
      return `${String(Number((t.deposit.amount * 10_000n) / t.total.amount) / 100)}%`;
    case "deal.balance":
      return money(t.balance);
    case "project.start": {
      // When work really begins: the earliest milestone, which may be later than the anchor date.
      const first = [...result.dates.values()].reduce<string | null>(
        (min, d) => (min === null || d.start < min ? d.start : min),
        null,
      );
      return longDay(first ?? deal.startDate);
    }
    case "project.end":
      return datesOk ? longDay(result.end) : null;
    case "project.deadline":
      return deal.deadline ? longDay(deal.deadline) : null;
    case "project.milestones":
      return String(deal.milestones.length);
    case "provider.name":
      return nonEmpty(deal.terms.providerName);
    case "terms.governing_law":
      return nonEmpty(deal.terms.governingLaw);
    case "terms.payment_days":
      return count(deal.terms.paymentDays, "day", "days");
    case "terms.revision_rounds":
      return deal.terms.revisionRounds === 0
        ? "no rounds"
        : count(deal.terms.revisionRounds, "round", "rounds");
    case "terms.notice_days":
      return count(deal.terms.noticeDays, "day", "days");
    case "terms.hourly_rate":
      return deal.terms.hourlyRate === null
        ? null
        : money({ amount: deal.terms.hourlyRate, currency: deal.currency });
    case "terms.retainer_hours":
      return deal.terms.retainerHours === null
        ? null
        : count(deal.terms.retainerHours, "hour", "hours");
    case "terms.confidentiality_years":
      return count(deal.terms.confidentialityYears, "year", "years");
  }
}

/** The blocks in reading order, with each clause's blocks in place of the clause. */
export const flowBlocks = (doc: DealDoc): FlowBlock[] =>
  doc.content.flatMap((b) => (b.type === "clause" ? b.content : [b]));

/** Every variable a document uses, in order, once each. */
export function variablesIn(doc: DealDoc): VariableKey[] {
  const keys = new Set<VariableKey>();
  const walk = (nodes: DealInline[] | undefined) => {
    for (const n of nodes ?? []) if (n.type === "variable") keys.add(n.attrs.key);
  };
  for (const b of flowBlocks(doc)) {
    if (b.type === "paragraph" || b.type === "heading") walk(b.content);
    else if (b.type !== "dataBlock")
      for (const item of b.content) for (const p of item.content) walk(p.content);
  }
  return [...keys];
}

/** The variables a document uses that have no value yet: sending is blocked until they do. */
export const missingIn = (doc: DealDoc, ctx: Context): VariableKey[] =>
  variablesIn(doc).filter((k) => resolve(k, ctx) === null);

// Templates. Short and plain on purpose; the user writes the rest.
const t = (s: string): DealInline => ({ type: "text", text: s });
const v = (key: VariableKey): DealInline => ({ type: "variable", attrs: { key } });

export function budgetTemplate(newId: NewId): DealDoc {
  return {
    type: "doc",
    content: [
      {
        type: "heading",
        attrs: { id: newId(), level: 1 },
        content: [t("Budget for "), v("client.company")],
      },
      {
        type: "paragraph",
        attrs: { id: newId() },
        content: [
          t("Prepared for "),
          v("client.name"),
          t(". The total is "),
          v("deal.total"),
          t("."),
        ],
      },
      { type: "dataBlock", attrs: { id: newId(), key: "budget_table" } },
      { type: "heading", attrs: { id: newId(), level: 2 }, content: [t("How payment works")] },
      {
        type: "paragraph",
        attrs: { id: newId() },
        content: [
          t("A deposit of "),
          v("deal.deposit"),
          t(" starts the work. The rest follows the schedule below."),
        ],
      },
      { type: "dataBlock", attrs: { id: newId(), key: "payment_schedule" } },
    ],
  };
}

export function timelineTemplate(newId: NewId): DealDoc {
  return {
    type: "doc",
    content: [
      { type: "heading", attrs: { id: newId(), level: 1 }, content: [t("Timeline")] },
      {
        type: "paragraph",
        attrs: { id: newId() },
        content: [
          t("Work starts on "),
          v("project.start"),
          t(" and ends on "),
          v("project.end"),
          t("."),
        ],
      },
      { type: "dataBlock", attrs: { id: newId(), key: "timeline_table" } },
      {
        type: "paragraph",
        attrs: { id: newId() },
        content: [t("Each milestone includes time for your review before the next one starts.")],
      },
    ],
  };
}

/** The document as plain text with its values filled, for history previews and checks. */
export function docText(doc: DealDoc, ctx: Context): string {
  const line = (nodes: DealInline[] | undefined) =>
    (nodes ?? [])
      .map((n) =>
        n.type === "text"
          ? n.text
          : n.type === "hardBreak"
            ? "\n"
            : (resolve(n.attrs.key, ctx) ?? `[ADD: ${VARIABLE_LABELS[n.attrs.key]}]`),
      )
      .join("");
  return flowBlocks(doc)
    .map((b) => {
      if (b.type === "dataBlock") return `[${DATA_BLOCK_LABELS[b.attrs.key]}]`;
      if (b.type === "paragraph" || b.type === "heading") return line(b.content);
      return b.content
        .map((item) => `- ${item.content.map((p) => line(p.content)).join("\n")}`)
        .join("\n");
    })
    .join("\n\n")
    .trim();
}
