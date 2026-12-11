/**
 * The one HTML renderer for deal documents: the editor preview, the client view (step 7) and
 * the PDF (step 11) all use it, so what the user sees is what the client gets. Every piece of
 * text is escaped; the output has no scripts and no outside resources.
 */
import { escapeHtml } from "../mail.js";
import {
  VARIABLE_LABELS,
  longDay,
  resolve,
  type Context,
  type DataBlockKey,
  type DealDoc,
  type DealInline,
  type FlowBlock,
} from "./document.js";
import type { Deal } from "./deal.js";
import { format } from "./money.js";
import { lineAmount } from "./pricing.js";

export const THEMES = ["plain", "studio", "ledger", "coast", "slate", "warm"] as const;
export type Theme = (typeof THEMES)[number];

interface ThemeStyle {
  label: string;
  font: string;
  heading: string;
  ink: string;
  muted: string;
  paper: string;
  accent: string;
  rule: string;
  band: string;
}

// System fonts only: nothing is loaded from outside, and PDFs look the same offline.
const SANS = `ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif`;
const SERIF = `ui-serif, Georgia, "Times New Roman", serif`;
const MONO = `ui-monospace, "SF Mono", Menlo, Consolas, monospace`;

export const THEME_STYLES: Record<Theme, ThemeStyle> = {
  plain: {
    label: "Plain",
    font: SANS,
    heading: SANS,
    ink: "#1a1a1a",
    muted: "#666666",
    paper: "#ffffff",
    accent: "#1a1a1a",
    rule: "#e2e2e2",
    band: "#f6f6f6",
  },
  studio: {
    label: "Studio",
    font: SANS,
    heading: SANS,
    ink: "#14161f",
    muted: "#5d6273",
    paper: "#ffffff",
    accent: "#4f46e5",
    rule: "#e3e4ee",
    band: "#f3f3fb",
  },
  ledger: {
    label: "Ledger",
    font: SERIF,
    heading: SERIF,
    ink: "#1f1d1a",
    muted: "#6b655c",
    paper: "#fdfcf9",
    accent: "#7a2e1f",
    rule: "#e6e0d5",
    band: "#f5f1e8",
  },
  coast: {
    label: "Coast",
    font: SANS,
    heading: SANS,
    ink: "#0f2530",
    muted: "#557079",
    paper: "#ffffff",
    accent: "#0e7490",
    rule: "#d7e7ec",
    band: "#eef7f9",
  },
  slate: {
    label: "Slate",
    font: SANS,
    heading: MONO,
    ink: "#e7e9ee",
    muted: "#9aa1b0",
    paper: "#16181d",
    accent: "#8ab4f8",
    rule: "#2c3038",
    band: "#1e2128",
  },
  warm: {
    label: "Warm",
    font: SERIF,
    heading: SANS,
    ink: "#2a211b",
    muted: "#7a6a5c",
    paper: "#fffaf5",
    accent: "#c2410c",
    rule: "#efdfd0",
    band: "#fbefe3",
  },
};

function css(theme: Theme): string {
  const s = THEME_STYLES[theme];
  return `
:root{color-scheme:${theme === "slate" ? "dark" : "light"}}
*{box-sizing:border-box}
body{margin:0;background:${s.paper};color:${s.ink};font:15px/1.6 ${s.font}}
.page{max-width:760px;margin:0 auto;padding:48px 40px}
h1,h2,h3{font-family:${s.heading};line-height:1.25;margin:1.6em 0 .5em}
h1{font-size:28px;margin-top:0;color:${s.accent}}
h2{font-size:19px}
h3{font-size:16px}
p{margin:0 0 .9em}
ul,ol{margin:0 0 .9em;padding-left:1.4em}
table{width:100%;border-collapse:collapse;margin:.5em 0 1.4em;font-variant-numeric:tabular-nums}
th{text-align:left;font-weight:600;color:${s.muted};font-size:12px;text-transform:uppercase;letter-spacing:.04em;border-bottom:1px solid ${s.rule};padding:8px}
td{border-bottom:1px solid ${s.rule};padding:8px;vertical-align:top}
.num{text-align:right;white-space:nowrap}
tfoot td{border-bottom:0}
tr.sum td{font-weight:600}
tr.total td{font-weight:700;background:${s.band};border-top:2px solid ${s.accent}}
.tag{display:inline-block;font-size:11px;color:${s.muted};border:1px solid ${s.rule};border-radius:99px;padding:0 6px;margin-left:6px}
.off{color:${s.muted};text-decoration:line-through}
.clause{break-inside:avoid-page}
.missing{background:#fff1c2;color:#6b4e00;border-radius:3px;padding:0 3px}
@media print{.page{padding:0}}`;
}

const h = escapeHtml;

function inline(nodes: DealInline[] | undefined, ctx: Context): string {
  return (nodes ?? [])
    .map((n) => {
      if (n.type === "hardBreak") return "<br>";
      if (n.type === "variable") {
        const value = resolve(n.attrs.key, ctx);
        return value === null
          ? `<span class="missing">[ADD: ${h(VARIABLE_LABELS[n.attrs.key])}]</span>`
          : h(value);
      }
      let out = h(n.text);
      for (const m of n.marks ?? [])
        out = m.type === "bold" ? `<strong>${out}</strong>` : `<em>${out}</em>`;
      return out;
    })
    .join("");
}

const quantity = (milli: number): string =>
  (milli / 1000).toLocaleString("en", { maximumFractionDigits: 3 });

export interface TableCell {
  text: string;
  /** Right-aligned figures. */
  num?: boolean;
  /** Columns this cell spans. */
  span?: number;
  /** A small label after the text, like "Add-on". */
  tag?: string;
}
export interface TableRow {
  cells: TableCell[];
  /** "off": an add-on not taken; "sum" and "total": the lines under the items. */
  kind?: "off" | "sum" | "total";
}
export interface TableData {
  head: TableCell[];
  body: TableRow[];
  foot: TableRow[];
}

function budgetData({ deal, result }: Context): TableData {
  const t = result.totals;
  const money = (amount: bigint) => format({ amount, currency: deal.currency });
  const foot: TableRow[] = [
    {
      kind: "sum",
      cells: [
        { text: "Subtotal", span: 3 },
        { text: format(t.subtotal), num: true },
      ],
    },
  ];
  if (t.discount.amount > 0n)
    foot.push({
      cells: [
        { text: "Discount", span: 3 },
        { text: `−${format(t.discount)}`, num: true },
      ],
    });
  if (deal.tax)
    foot.push({
      cells: [
        { text: `${deal.tax.label} (${String(deal.tax.bp / 100)}%)`, span: 3 },
        { text: format(t.tax), num: true },
      ],
    });
  foot.push({
    kind: "total",
    cells: [
      { text: "Total", span: 3 },
      { text: format(t.total), num: true },
    ],
  });
  return {
    head: [
      { text: "Item" },
      { text: "Qty", num: true },
      { text: "Price", num: true },
      { text: "Amount", num: true },
    ],
    body: deal.items.map((i) => ({
      ...(i.optional && !i.selected && { kind: "off" as const }),
      cells: [
        { text: i.label, ...(i.optional && { tag: i.selected ? "Add-on" : "Optional" }) },
        { text: quantity(i.quantityMilli), num: true },
        { text: money(i.unitPrice), num: true },
        { text: format(lineAmount(i, deal.currency)), num: true },
      ],
    })),
    foot,
  };
}

function dueText(due: Deal["schedule"][number]["due"], ctx: Context): string {
  if (due.kind === "on_signing") return "On signing";
  if (due.kind === "on_date") return longDay(due.date);
  const m = ctx.deal.milestones.find((x) => x.id === due.milestoneId);
  return m ? `On delivery of ${m.title}` : "[ADD: milestone]";
}

function scheduleData(ctx: Context): TableData {
  return {
    head: [
      { text: "Payment" },
      { text: "Due" },
      { text: "Share", num: true },
      { text: "Amount", num: true },
    ],
    body: ctx.deal.schedule.map((p) => {
      const amount = ctx.result.payments.find((x) => x.id === p.id)?.amount;
      return {
        cells: [
          { text: p.label },
          { text: dueText(p.due, ctx) },
          { text: `${String(p.bp / 100)}%`, num: true },
          { text: amount ? format(amount) : "", num: true },
        ],
      };
    }),
    foot: [],
  };
}

function timelineData(ctx: Context): TableData {
  return {
    head: [
      { text: "Milestone" },
      { text: "Starts" },
      { text: "Delivered" },
      { text: "Your review" },
    ],
    body: ctx.deal.milestones.map((m) => {
      const d = ctx.result.dates.get(m.id);
      const review =
        m.reviewDays && d ? `${String(m.reviewDays)} days, until ${longDay(d.reviewEnd)}` : "None";
      return {
        cells: [
          { text: m.title },
          { text: d ? longDay(d.start) : "?" },
          { text: d ? longDay(d.end) : "?" },
          { text: review },
        ],
      };
    }),
    foot: [],
  };
}

const TABLE_DATA: Record<DataBlockKey, (ctx: Context) => TableData> = {
  budget_table: budgetData,
  payment_schedule: scheduleData,
  timeline_table: timelineData,
};

/** A table's rows from the deal: the same figures in HTML, the PDF and Word. */
export const tableData = (key: DataBlockKey, ctx: Context): TableData => TABLE_DATA[key](ctx);

function cellHtml(c: TableCell, tag: "td" | "th"): string {
  const attrs = `${c.span ? ` colspan="${String(c.span)}"` : ""}${c.num ? ' class="num"' : ""}`;
  return `<${tag}${attrs}>${h(c.text)}${c.tag ? `<span class="tag">${h(c.tag)}</span>` : ""}</${tag}>`;
}
const rowHtml = (r: TableRow) =>
  `<tr${r.kind ? ` class="${r.kind}"` : ""}>${r.cells.map((c) => cellHtml(c, "td")).join("")}</tr>`;

function tableHtml(key: DataBlockKey, ctx: Context): string {
  const t = tableData(key, ctx);
  const foot = t.foot.length ? `<tfoot>${t.foot.map(rowHtml).join("")}</tfoot>` : "";
  return `<table><thead><tr>${t.head.map((c) => cellHtml(c, "th")).join("")}</tr></thead><tbody>${t.body.map(rowHtml).join("")}</tbody>${foot}</table>`;
}

/** The document's body as HTML. */
export function renderBody(doc: DealDoc, ctx: Context): string {
  return doc.content
    .map((b) =>
      b.type === "clause"
        ? `<section class="clause">${b.content.map((c) => block(c, ctx)).join("\n")}</section>`
        : block(b, ctx),
    )
    .join("\n");
}

function block(b: FlowBlock, ctx: Context): string {
  switch (b.type) {
    case "paragraph":
      return `<p>${inline(b.content, ctx)}</p>`;
    case "heading":
      return `<h${String(b.attrs.level)}>${inline(b.content, ctx)}</h${String(b.attrs.level)}>`;
    case "dataBlock":
      return tableHtml(b.attrs.key, ctx);
    default: {
      const tag = b.type === "orderedList" ? "ol" : "ul";
      const start =
        b.type === "orderedList" && b.attrs.start && b.attrs.start !== 1
          ? ` start="${String(b.attrs.start)}"`
          : "";
      const items = b.content
        .map((i) => `<li>${i.content.map((p) => inline(p.content, ctx)).join("<br>")}</li>`)
        .join("");
      return `<${tag}${start}>${items}</${tag}>`;
    }
  }
}

/** A whole HTML page for one document in a theme. */
export function renderDocument(doc: DealDoc, ctx: Context, theme: Theme, title: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${h(title)}</title><style>${css(theme)}</style></head><body><main class="page">${renderBody(doc, ctx)}</main></body></html>`;
}

/**
 * Several documents as one page, in order, each starting on a new printed page. This is what is
 * signed: its exact text is frozen and hashed at the first signature (M5 step 9).
 */
export function renderPacket(
  docs: { title: string; content: DealDoc }[],
  ctx: Context,
  theme: Theme,
  title: string,
): string {
  const body = docs
    .map(
      (d, i) =>
        `<section class="doc"${i ? ' style="break-before:page"' : ""} aria-label="${h(d.title)}">${renderBody(d.content, ctx)}</section>`,
    )
    .join("\n");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${h(title)}</title><style>${css(theme)}\n.doc+.doc{margin-top:48px;padding-top:32px;border-top:1px solid ${THEME_STYLES[theme].rule}}</style></head><body><main class="page">${body}</main></body></html>`;
}
