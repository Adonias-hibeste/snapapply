// A free stand-in for the deal pack AI, so the review screen can be built and tested without
// spending money. It understands a few plain instructions by rule ("deposit 40%", "pay within 30
// days", "remove the liability clause", "add hosting for $200") and answers like the model would:
// with operations, which go through the same checks.
import type { z } from "zod";
import { CLAUSES } from "@applyvue/core/deal/contract";
import { CLAUSE_KEYS, type ClauseKey } from "@applyvue/core/deal/document";
import type { DealOp } from "@applyvue/core/deal/ops";
import {
  AiError,
  type AiProvider,
  type StructuredRequest,
  type StructuredResult,
} from "../provider.js";
import type { clauseOutput, draftOutput, dealEditOutput } from "./dealAi.js";
import { standInSummary } from "./comments.js";
import { standInExplain } from "./explain.js";

interface SeenDeal {
  items: { id: string; label: string; unitPrice: number }[];
  milestones: { id: string; title: string }[];
  schedule: { percent: number; due: string }[];
  contract: { clausesOn: ClauseKey[]; clausesOff: ClauseKey[] } | string;
}

const section = (text: string, name: string) =>
  new RegExp(`<${name}>\\n([\\s\\S]*?)\\n</${name}>`).exec(text)?.[1] ?? "";

function seenDeal(text: string): SeenDeal {
  const line = /^Deal data:\n(.*)$/m.exec(text)?.[1] ?? "{}";
  return JSON.parse(line) as SeenDeal;
}

const num = (s: string | undefined) => Number((s ?? "0").replace(/,/g, ""));

/** Clause keys whose title or key appears in the text. */
function clausesNamed(text: string): ClauseKey[] {
  const t = text.toLowerCase();
  return CLAUSE_KEYS.filter(
    (k) => t.includes(CLAUSES[k].title.toLowerCase()) || t.includes(k.replace(/_/g, " ")),
  );
}

export function standInEdit(text: string): z.infer<typeof dealEditOutput> {
  const ask = section(text, "instruction");
  const deal = seenDeal(text);
  const on = typeof deal.contract === "string" ? [] : deal.contract.clausesOn;
  const ops: DealOp[] = [];
  const reason = "Asked for";
  let m: RegExpExecArray | null;

  if ((m = /deposit\D{0,12}(\d{1,3}(?:\.\d+)?)\s*%/i.exec(ask))) {
    const p = num(m[1]);
    ops.push({ op: "set_deposit", percent: p, reason });
    // The schedule follows, so the deposit and the payment on signing still match.
    const later = deal.schedule.filter((s) => s.due !== "signing");
    const targets = later.length
      ? later
      : deal.milestones.map((x) => ({ due: `milestone ${x.id}` }));
    if (targets.length && p < 100) {
      const each = Math.floor(((100 - p) / targets.length) * 100) / 100;
      ops.push({
        op: "set_schedule",
        steps: [
          { label: "Deposit", percent: p, due: "signing", milestoneId: null, date: null },
          ...targets.map((s, i) => {
            const mid = s.due.startsWith("milestone ") ? s.due.slice(10) : null;
            const date = s.due.startsWith("date ") ? s.due.slice(5) : null;
            return {
              label: deal.milestones.find((x) => x.id === mid)?.title ?? "Payment",
              percent:
                i === targets.length - 1
                  ? Math.round((100 - p - each * (targets.length - 1)) * 100) / 100
                  : each,
              due: mid ? ("milestone" as const) : date ? ("date" as const) : ("signing" as const),
              milestoneId: mid,
              date,
            };
          }),
        ],
        reason: "So the schedule matches the deposit",
      });
    }
  } else if (/\b(no|remove|drop)( the)? deposit\b/i.test(ask)) {
    ops.push({ op: "set_deposit", percent: null, reason });
  }
  if ((m = /discount\D{0,12}(\d{1,2}(?:\.\d+)?)\s*%/i.exec(ask))) {
    ops.push({ op: "set_discount", percent: num(m[1]), reason });
  }
  m = /(?:pay(?:ment)?s?\D{0,20}(?:within|in)\s+(\d{1,3})\s*days|net\s?(\d{1,3}))/i.exec(ask);
  const paymentDays = m ? num(m[1] ?? m[2]) : null;
  m = /(\d{1,2})\s+(?:rounds?|revisions?)/i.exec(ask);
  const revisionRounds = m ? num(m[1]) : null;
  m = /(?:law|laws) of ([A-Z][\w .'-]{1,60}?)(?:[.,;]|$| and )/.exec(ask);
  const governingLaw = m?.[1]?.trim() ?? null;
  if (paymentDays !== null || revisionRounds !== null || governingLaw !== null) {
    ops.push({
      op: "set_terms",
      paymentDays,
      revisionRounds,
      noticeDays: null,
      confidentialityYears: null,
      hourlyRate: null,
      retainerHours: null,
      governingLaw,
      reason,
    });
  }
  for (const part of ask.split(/\band\b|[.;]/i)) {
    const remove = /\b(remove|drop|without|turn off)\b/i.test(part);
    const add = /\b(add|include|turn on)\b/i.test(part) && /clause/i.test(part);
    for (const key of clausesNamed(part)) {
      if (remove && on.includes(key)) ops.push({ op: "toggle_clause", key, on: false, reason });
      if (add && !on.includes(key)) ops.push({ op: "toggle_clause", key, on: true, reason });
    }
    const item =
      /\badd (?:an? )?(add-on|optional)?\s*:?\s*(.+?) (?:for|at) \$?([\d,]+(?:\.\d{1,2})?)/i.exec(
        part,
      );
    if (item?.[2] && !/clause/i.test(part)) {
      ops.push({
        op: "add_item",
        id: "new1",
        label: item[2]
          .replace(/^(?:a|an|the)\s+/i, "")
          .trim()
          .slice(0, 200),
        quantity: 1,
        unitPrice: num(item[3]),
        optional: Boolean(item[1]),
        reason,
      });
    }
  }
  return {
    note: ops.length
      ? "Here are the changes. The free stand-in made them by rule, not with a model."
      : "The free stand-in only understands a few things: a deposit or discount percentage, days to pay, rounds of changes, adding or removing a clause, and adding a row with a price.",
    ops,
  };
}

export function standInClauses(text: string): z.infer<typeof clauseOutput> {
  const job = section(text, "job").toLowerCase();
  const deal = seenDeal(text);
  const on = typeof deal.contract === "string" ? [] : deal.contract.clausesOn;
  const want: { key: ClauseKey; on: boolean; reason: string }[] = [];
  const suggest = (key: ClauseKey, yes: boolean, reason: string) => {
    if (on.includes(key) !== yes) want.push({ key, on: yes, reason });
  };
  // A confidentiality agreement only gets its own clauses.
  if (on.some((k) => k.startsWith("nda_"))) {
    if (!on.includes("nda_return"))
      suggest("nda_return", true, "Asks for the information back or destroyed when you're done.");
    return {
      note: want.length
        ? "Suggested by rule by the free stand-in."
        : "Nothing to suggest: the agreement already has the usual clauses.",
      suggestions: want,
    };
  }
  if (/\b(hourly|per hour|\/hr)\b/.test(job))
    suggest("hourly", true, "The job is paid by the hour.");
  if (/\b(ongoing|retainer|monthly|long[- ]term)\b/.test(job))
    suggest("retainer", true, "The work sounds ongoing, so reserve hours each month.");
  if (/\b(confidential|nda|patient|health|medical|financial|personal data)\b/.test(job))
    suggest("confidentiality", true, "The work involves sensitive information.");
  if (/\b(team|staff|developers)\b/.test(job))
    suggest(
      "non_solicit",
      true,
      "You'll work with their team; this stops either side hiring the other's people.",
    );
  suggest("late_payment", true, "It gives you a fair step to take when an invoice is late.");
  suggest("liability", true, "It limits what you could owe if something goes wrong.");
  return {
    note: want.length
      ? "Suggested by rule by the free stand-in, from words in the job post."
      : "Nothing to suggest: the contract already covers what the post mentions.",
    suggestions: want.slice(0, 6),
  };
}

export function standInDraft(text: string): z.infer<typeof draftOutput> {
  const job = section(text, "job");
  // Bullet lines in the post become rows; otherwise a plain three-step scope.
  const bullets = job
    .split("\n")
    .map((l) => /^\s*(?:[-*•]|\d+[.)])\s+(.{3,120})/.exec(l)?.[1]?.trim())
    .filter((l): l is string => Boolean(l))
    .slice(0, 6);
  const labels = bullets.length ? bullets : ["Design", "Build", "Testing and launch"];
  return {
    note: "A first scope from the post by the free stand-in: check the hours and labels.",
    items: labels.map((label) => ({
      label,
      hours: 8,
      optional: /nice to have|bonus/i.test(label),
    })),
    milestones: (labels.length > 4 ? labels.slice(0, 4) : labels).map((title) => ({
      title,
      durationDays: 7,
      reviewDays: 2,
    })),
  };
}

export class StandInDealAi implements AiProvider {
  generateStructured<T>(request: StructuredRequest<T>): Promise<StructuredResult<T>> {
    const started = Date.now();
    const raw =
      request.schemaName === "deal_edit"
        ? standInEdit(request.text)
        : request.schemaName === "deal_clauses"
          ? standInClauses(request.text)
          : request.schemaName === "deal_draft"
            ? standInDraft(request.text)
            : request.schemaName === "deal_explain"
              ? standInExplain(request.text)
              : request.schemaName === "deal_comment"
                ? // A client's comment read by the same rules as an instruction.
                  standInEdit(request.text.replace(/<(\/?)comment>/g, "<$1instruction>"))
                : request.schemaName === "deal_comment_summary"
                  ? standInSummary(request.text)
                  : null;
    if (!raw) return Promise.reject(new AiError("invalid_output", "No stand-in for this task"));
    const parsed = request.schema.safeParse(raw);
    if (!parsed.success) {
      return Promise.reject(new AiError("invalid_output", "Stand-in output failed its schema"));
    }
    return Promise.resolve({
      data: parsed.data,
      model: "stand-in",
      usage: { inputTokens: 0, outputTokens: 0, costUsd: 0 },
      latencyMs: Date.now() - started,
    });
  }
}
