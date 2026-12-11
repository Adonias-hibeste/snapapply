/**
 * Changes to a deal, as plain functions that return a new deal. The tables and the timeline
 * use them now; AI edits and client comments (steps 5 and 8) will apply the same changes.
 */
import type { Deal, LineItem, Milestone, PaymentStep } from "./deal.js";
import { FULL_BP } from "./money.js";

type NewId = () => string;

export const addItem = (deal: Deal, newId: NewId, optional = false): Deal => ({
  ...deal,
  items: [
    ...deal.items,
    {
      id: newId(),
      label: optional ? "Add-on" : "Item",
      quantityMilli: 1000,
      unitPrice: 0n,
      optional,
      selected: !optional,
    },
  ],
});

export const updateItem = (deal: Deal, id: string, patch: Partial<Omit<LineItem, "id">>): Deal => ({
  ...deal,
  items: deal.items.map((i) => (i.id === id ? { ...i, ...patch } : i)),
});

export const removeItem = (deal: Deal, id: string): Deal => ({
  ...deal,
  items: deal.items.filter((i) => i.id !== id),
});

/** Moves a row up (-1) or down (+1) in its list. */
export function moveRow<T extends { id: string }>(rows: T[], id: string, by: -1 | 1): T[] {
  const from = rows.findIndex((r) => r.id === id);
  const to = from + by;
  if (from < 0 || to < 0 || to >= rows.length) return rows;
  const next = [...rows];
  const [row] = next.splice(from, 1);
  if (row) next.splice(to, 0, row);
  return next;
}

/** A new milestone after the last one, two weeks long with three days of review. */
export function addMilestone(deal: Deal, newId: NewId): Deal {
  const last = deal.milestones.at(-1);
  const m: Milestone = {
    id: newId(),
    title: "Milestone",
    durationDays: 14,
    reviewDays: 3,
    lagDays: 0,
    dependsOn: last ? [last.id] : [],
  };
  return { ...deal, milestones: [...deal.milestones, m] };
}

export const updateMilestone = (
  deal: Deal,
  id: string,
  patch: Partial<Omit<Milestone, "id">>,
): Deal => ({
  ...deal,
  milestones: deal.milestones.map((m) => (m.id === id ? { ...m, ...patch } : m)),
});

/**
 * Removes a milestone. What waited on it now waits on what it waited on, so the order holds.
 * Payments due on it are left pointing at it, so the checker asks the user where they go.
 */
export function removeMilestone(deal: Deal, id: string): Deal {
  const gone = deal.milestones.find((m) => m.id === id);
  if (!gone) return deal;
  return {
    ...deal,
    milestones: deal.milestones
      .filter((m) => m.id !== id)
      .map((m) =>
        m.dependsOn.includes(id)
          ? {
              ...m,
              dependsOn: [...new Set([...m.dependsOn.filter((d) => d !== id), ...gone.dependsOn])],
            }
          : m,
      ),
  };
}

/** Changes a milestone's length (at least one day), as dragging the bar's end does. */
export const resizeMilestone = (deal: Deal, id: string, days: number): Deal =>
  updateMilestone(deal, id, { durationDays: Math.max(1, Math.min(3650, Math.round(days))) });

export function addPaymentStep(deal: Deal, newId: NewId): Deal {
  const last = deal.milestones.at(-1);
  const step: PaymentStep = {
    id: newId(),
    label: "Payment",
    bp: Math.max(0, FULL_BP - deal.schedule.reduce((s, p) => s + p.bp, 0)),
    due: last ? { kind: "on_milestone", milestoneId: last.id } : { kind: "on_signing" },
  };
  return { ...deal, schedule: [...deal.schedule, step] };
}

export const updatePaymentStep = (
  deal: Deal,
  id: string,
  patch: Partial<Omit<PaymentStep, "id">>,
): Deal => ({
  ...deal,
  schedule: deal.schedule.map((p) => (p.id === id ? { ...p, ...patch } : p)),
});

export const removePaymentStep = (deal: Deal, id: string): Deal => ({
  ...deal,
  schedule: deal.schedule.filter((p) => p.id !== id),
});

/** One-click fix: the last payment takes whatever makes the schedule 100%. Null if it can't. */
export function fillSchedule(deal: Deal): Deal | null {
  const last = deal.schedule.at(-1);
  if (!last) return null;
  const others = deal.schedule.slice(0, -1).reduce((s, p) => s + p.bp, 0);
  if (others > FULL_BP) return null;
  return updatePaymentStep(deal, last.id, { bp: FULL_BP - others });
}

/** One-click fix: the deposit becomes the share of the payments due on signing. */
export function depositFromSchedule(deal: Deal): Deal {
  const bp = deal.schedule.filter((p) => p.due.kind === "on_signing").reduce((s, p) => s + p.bp, 0);
  return { ...deal, deposit: bp > 0 ? { kind: "percent", bp: Math.min(bp, FULL_BP) } : null };
}

/** "1.5" → 1500 thousandths; null unless a plain number with up to three decimals. */
export function parseQuantity(text: string): number | null {
  const m = /^(\d{1,9})(?:\.(\d{1,3}))?$/.exec(text.trim().replace(/,/g, ""));
  if (!m) return null;
  return Number(m[1]) * 1000 + Number((m[2] ?? "").padEnd(3, "0") || "0");
}

/** "12.5" → 1250 basis points; null unless 0 to 100 with up to two decimals. */
export function parsePercent(text: string): number | null {
  const m = /^(\d{1,3})(?:\.(\d{1,2}))?$/.exec(text.trim().replace(/%$/, "").trim());
  if (!m) return null;
  const bp = Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0") || "0");
  return bp <= FULL_BP ? bp : null;
}

/** Minor units back to "1234.50" for an input (no grouping, so it parses back). */
export const minorToInput = (minor: bigint): string => {
  const neg = minor < 0n;
  const abs = neg ? -minor : minor;
  const cents = (abs % 100n).toString().padStart(2, "0");
  return `${neg ? "-" : ""}${(abs / 100n).toString()}${cents === "00" ? "" : `.${cents}`}`;
};
