/**
 * Smart suggestions (M5 step 6): tips on a deal worked out by code, free and the same every
 * time, each with a fix made of the same operations the AI uses. The checker says what is wrong;
 * these say what is weak (no deposit, most money at the end, no review time, a missing clause
 * that protects the user). The user can apply a fix in one click or dismiss the tip for good.
 */
import { CLAUSES, clausesIn } from "./contract.js";
import type { Deal } from "./deal.js";
import type { ClauseKey } from "./document.js";
import { FULL_BP } from "./money.js";
import type { DealOp, DealState } from "./ops.js";

type Step = Extract<DealOp, { op: "set_schedule" }>["steps"][number];

export const SUGGESTION_IDS = [
  "deposit_none",
  "deposit_low",
  "back_loaded",
  "no_review_days",
  "slow_payment",
  "clause_late_payment",
  "clause_ownership",
  "clause_liability",
  "clause_termination",
  "clause_change_requests",
  "clause_nda_return",
] as const;
export type SuggestionId = (typeof SUGGESTION_IDS)[number];

export interface Suggestion {
  id: SuggestionId;
  title: string;
  detail: string;
  /** The button text for the fix. */
  fix: string;
  ops: DealOp[];
  /** Contract fixes open in the review instead of applying at once. */
  review: boolean;
}

/** Shares of a remainder in percent with two decimals; the last one takes the rounding. */
function shares(rest: number, weights: number[]): number[] {
  const total = weights.reduce((s, w) => s + w, 0);
  const out = weights.map(
    (w) => Math.floor((total > 0 ? (rest * w) / total : rest / weights.length) * 100) / 100,
  );
  if (out.length) {
    const others = out.slice(0, -1).reduce((s, x) => s + x, 0);
    out[out.length - 1] = Math.round((rest - others) * 100) / 100;
  }
  return out;
}

const laterStep = (p: Deal["schedule"][number], percent: number): Step => ({
  label: p.label,
  percent,
  due: p.due.kind === "on_milestone" ? "milestone" : p.due.kind === "on_date" ? "date" : "signing",
  milestoneId: p.due.kind === "on_milestone" ? p.due.milestoneId : null,
  date: p.due.kind === "on_date" ? p.due.date : null,
});

/** One payment per milestone, sharing what is left after the deposit equally. */
function perMilestone(deal: Deal, rest: number): Step[] {
  const parts = shares(
    rest,
    deal.milestones.map(() => 1),
  );
  return deal.milestones.map((m, i) => ({
    label: m.title,
    percent: parts[i] ?? 0,
    due: "milestone",
    milestoneId: m.id,
    date: null,
  }));
}

/**
 * The schedule for a new deposit: the deposit on signing, the later payments keeping their
 * proportions in what is left (or one per milestone if there are none). Null if it can't.
 */
export function depositSchedule(deal: Deal, percent: number): DealOp | null {
  if (percent <= 0 || percent >= 100) return null;
  const later = deal.schedule.filter((p) => p.due.kind !== "on_signing");
  const rest = 100 - percent;
  let steps: Step[];
  if (later.length) {
    const parts = shares(
      rest,
      later.map((p) => p.bp),
    );
    steps = later.map((p, i) => laterStep(p, parts[i] ?? 0));
  } else if (deal.milestones.length) {
    steps = perMilestone(deal, rest);
  } else {
    return null;
  }
  return {
    op: "set_schedule",
    steps: [{ label: "Deposit", percent, due: "signing", milestoneId: null, date: null }, ...steps],
    reason: "So the payment on signing matches the deposit",
  };
}

const depositOps = (deal: Deal, percent: number, reason: string): DealOp[] => {
  const schedule = depositSchedule(deal, percent);
  return schedule ? [{ op: "set_deposit", percent, reason }, schedule] : [];
};

const PROTECT: {
  key: ClauseKey;
  id: SuggestionId;
  detail: string;
  when?: (on: Set<ClauseKey>) => boolean;
}[] = [
  {
    key: "late_payment",
    id: "clause_late_payment",
    detail: "Without it you have no agreed step when an invoice is late.",
  },
  {
    key: "ownership",
    id: "clause_ownership",
    detail: "Without it the client may own the work before paying for it.",
  },
  {
    key: "liability",
    id: "clause_liability",
    detail: "Without it there is no limit on what you could owe if something goes wrong.",
  },
  {
    key: "termination",
    id: "clause_termination",
    detail: "Without it, if the client stops the project you may not be paid for work done.",
  },
  {
    key: "change_requests",
    id: "clause_change_requests",
    detail:
      "You limit rounds of changes, but new requests aren't priced, so extra work can creep in.",
    when: (on) => on.has("revisions"),
  },
];

export function suggestions(state: DealState): Suggestion[] {
  const { deal } = state;
  const out: Suggestion[] = [];
  const dismissed = new Set(deal.dismissed);
  const upfront = deal.schedule
    .filter((p) => p.due.kind === "on_signing")
    .reduce((s, p) => s + p.bp, 0);

  // Money first: what is paid and when.
  if (!deal.deposit && upfront === 0) {
    const ops = depositOps(deal, 30, "Work starts once the deposit arrives");
    if (ops.length)
      out.push({
        id: "deposit_none",
        title: "No deposit",
        detail: "A deposit shows the client is committed and covers you if they disappear early.",
        fix: "Ask for 30% up front",
        ops,
        review: false,
      });
  } else if (deal.deposit?.kind === "percent" && deal.deposit.bp > 0 && deal.deposit.bp < 2000) {
    const ops = depositOps(deal, 25, "A deposit under 20% covers little if the client stops");
    if (ops.length)
      out.push({
        id: "deposit_low",
        title: "Small deposit",
        detail: `${String(deal.deposit.bp / 100)}% covers little of your time if the client stops early.`,
        fix: "Raise it to 25%",
        ops,
        review: false,
      });
  }

  const last = deal.schedule.at(-1);
  if (
    last &&
    last.due.kind !== "on_signing" &&
    last.bp > FULL_BP / 2 &&
    deal.milestones.length >= 2
  ) {
    const kept = Math.min(upfront, FULL_BP) / 100;
    out.push({
      id: "back_loaded",
      title: "Most of the money comes at the end",
      detail: `${String(last.bp / 100)}% is due with the last payment, so you carry the risk for the whole project.`,
      fix: "One payment per milestone",
      ops: [
        {
          op: "set_schedule",
          steps: [
            ...(kept > 0
              ? [
                  {
                    label: "Deposit",
                    percent: kept,
                    due: "signing" as const,
                    milestoneId: null,
                    date: null,
                  },
                ]
              : []),
            ...perMilestone(deal, 100 - kept),
          ],
          reason: "You're paid as each part is delivered",
        },
      ],
      review: false,
    });
  }

  const noReview = deal.milestones.filter((m) => m.reviewDays === 0);
  if (noReview.length) {
    out.push({
      id: "no_review_days",
      title: "No time for the client's review",
      detail: `${String(noReview.length)} ${noReview.length === 1 ? "milestone has" : "milestones have"} no review days, so a slow reply pushes your next step back.`,
      fix: "Add 2 review days to each",
      ops: noReview.map((m): DealOp => ({
        op: "update_milestone",
        id: m.id,
        title: null,
        durationDays: null,
        reviewDays: 2,
        reason: null,
      })),
      review: false,
    });
  }

  // The contract: terms and the clauses that protect the user.
  const contract = state.docs.contract;
  if (contract) {
    const on = clausesIn(contract);
    const nda = [...on].some((k) => k.startsWith("nda_"));
    if (!nda && on.has("payment") && deal.terms.paymentDays > 30) {
      out.push({
        id: "slow_payment",
        title: "Long time to pay",
        detail: `The client has ${String(deal.terms.paymentDays)} days to pay each invoice. 14 is common for freelance work.`,
        fix: "Make it 14 days",
        ops: [
          {
            op: "set_terms",
            paymentDays: 14,
            revisionRounds: null,
            noticeDays: null,
            confidentialityYears: null,
            hourlyRate: null,
            retainerHours: null,
            governingLaw: null,
            reason: "Paid sooner",
          },
        ],
        review: true,
      });
    }
    if (nda) {
      if (!on.has("nda_return"))
        out.push({
          id: "clause_nda_return",
          title: `No "${CLAUSES.nda_return.title}" clause`,
          detail: "Without it nothing says the information comes back or is destroyed at the end.",
          fix: "Add the clause",
          ops: [{ op: "toggle_clause", key: "nda_return", on: true, reason: null }],
          review: true,
        });
    } else {
      for (const p of PROTECT) {
        if (on.has(p.key) || (p.when && !p.when(on))) continue;
        out.push({
          id: p.id,
          title: `No "${CLAUSES[p.key].title}" clause`,
          detail: p.detail,
          fix: "Add the clause",
          ops: [{ op: "toggle_clause", key: p.key, on: true, reason: null }],
          review: true,
        });
      }
    }
  }
  return out.filter((s) => !dismissed.has(s.id));
}
