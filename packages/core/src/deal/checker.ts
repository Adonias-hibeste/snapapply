/**
 * The consistency checker: money, percentages and dates are checked by code, never by a model
 * (ARCHITECTURE "Deal pack"). Errors block sending; warnings are shown with a fix.
 */
import type { Deal } from "./deal.js";
import { FULL_BP, format, money, split, type Money } from "./money.js";
import { totals, type Totals } from "./pricing.js";
import { projectEnd, schedule, type Scheduled } from "./timeline.js";

export type IssueCode =
  | "duplicate_id"
  | "no_items"
  | "schedule_not_full"
  | "empty_schedule"
  | "unknown_milestone"
  | "unknown_dependency"
  | "dependency_cycle"
  | "deposit_mismatch"
  | "no_deposit_step"
  | "date_before_start"
  | "past_deadline"
  | "payment_before_work"
  | "discount_whole"
  | "empty_label"
  | "no_payment_instructions";

export interface Issue {
  code: IssueCode;
  severity: "error" | "warning";
  message: string;
  /** The rows the issue is about, for highlighting them. */
  ids: string[];
}

export interface CheckResult {
  ok: boolean;
  issues: Issue[];
  totals: Totals;
  /** One amount per payment step, adding up to the total exactly. */
  payments: { id: string; amount: Money }[];
  dates: Map<string, Scheduled>;
  end: string;
}

export function check(deal: Deal): CheckResult {
  const issues: Issue[] = [];
  const err = (code: IssueCode, message: string, ids: string[] = []) =>
    issues.push({ code, severity: "error", message, ids });
  const warn = (code: IssueCode, message: string, ids: string[] = []) =>
    issues.push({ code, severity: "warning", message, ids });

  // Ids are what edits point at, so they must be unique across the whole deal.
  const seen = new Set<string>();
  for (const x of [...deal.items, ...deal.milestones, ...deal.schedule]) {
    if (seen.has(x.id)) err("duplicate_id", `The id "${x.id}" is used twice.`, [x.id]);
    seen.add(x.id);
  }
  for (const x of [...deal.items, ...deal.milestones, ...deal.schedule]) {
    const label = "label" in x ? x.label : x.title;
    if (!label.trim()) warn("empty_label", "A row has no name.", [x.id]);
  }

  const t = totals(deal);
  if (!deal.items.some((i) => !i.optional))
    err("no_items", "Add at least one item that isn't an add-on.");
  if (deal.discount && t.subtotal.amount > 0n && t.discount.amount === t.subtotal.amount) {
    warn("discount_whole", "The discount takes the whole price.");
  }

  // Payment schedule: percentages add up to 100%, and the steps point at real milestones.
  const bp = deal.schedule.reduce((s, p) => s + p.bp, 0);
  if (!deal.schedule.length) err("empty_schedule", "Add at least one payment step.");
  else if (bp !== FULL_BP) {
    err(
      "schedule_not_full",
      `The payment steps add up to ${bp / 100}%, not 100%.`,
      deal.schedule.map((p) => p.id),
    );
  }
  const milestoneIds = new Set(deal.milestones.map((m) => m.id));
  for (const p of deal.schedule) {
    if (p.due.kind === "on_milestone" && !milestoneIds.has(p.due.milestoneId)) {
      err("unknown_milestone", `"${p.label}" is due on a milestone that doesn't exist.`, [p.id]);
    }
  }
  const amounts = deal.schedule.length
    ? split(
        t.total,
        deal.schedule.map((p) => p.bp),
      )
    : [];
  const payments = deal.schedule.map((p, i) => ({
    id: p.id,
    amount: amounts[i] ?? money(0n, deal.currency),
  }));

  // The deposit is what is paid on signing; the two must say the same amount.
  if (deal.deposit && t.deposit.amount > 0n) {
    const onSigning = payments.filter((_, i) => deal.schedule[i]?.due.kind === "on_signing");
    const paid = onSigning.reduce((s, p) => s + p.amount.amount, 0n);
    if (!onSigning.length) {
      err(
        "no_deposit_step",
        `The deposit is ${format(t.deposit)}, but no payment is due on signing.`,
      );
    } else if (paid !== t.deposit.amount && bp === FULL_BP) {
      err(
        "deposit_mismatch",
        `The deposit is ${format(t.deposit)}, but ${format({ amount: paid, currency: deal.currency })} is due on signing.`,
        onSigning.map((p) => p.id),
      );
    }
  }

  // Money due on signing needs a way to pay it (M5 step 10).
  const dueOnSigning = deal.schedule.some((p) => p.due.kind === "on_signing" && p.bp > 0);
  if ((t.deposit.amount > 0n || dueOnSigning) && !deal.payment.instructions.trim()) {
    warn(
      "no_payment_instructions",
      "A payment is due on signing, but the client isn't told how to pay. Add payment instructions.",
    );
  }

  // Dates: dependencies exist and don't loop; nothing before the start; the end meets the deadline.
  const { dates, problems } = schedule(deal);
  for (const p of problems) {
    if (p.kind === "unknown_dependency") {
      err("unknown_dependency", "A milestone depends on one that doesn't exist.", [p.id]);
    } else {
      err("dependency_cycle", "These milestones wait on each other, so none can start.", p.ids);
    }
  }
  for (const p of deal.schedule) {
    if (p.due.kind === "on_date" && p.due.date < deal.startDate) {
      err("date_before_start", `"${p.label}" is due before the project starts.`, [p.id]);
    }
  }
  const end = projectEnd(dates, deal.startDate);
  if (deal.deadline && end > deal.deadline) {
    warn("past_deadline", `The work ends on ${end}, after the deadline of ${deal.deadline}.`);
  }
  // More than the deposit due before any milestone is delivered is unusual for the client.
  const upfront = deal.schedule
    .filter((p) => p.due.kind === "on_signing")
    .reduce((s, p) => s + p.bp, 0);
  if (deal.milestones.length && upfront === FULL_BP) {
    warn(
      "payment_before_work",
      "Everything is due on signing; most clients expect to pay as work is delivered.",
    );
  }

  return {
    ok: !issues.some((i) => i.severity === "error"),
    issues,
    totals: t,
    payments,
    dates,
    end,
  };
}
