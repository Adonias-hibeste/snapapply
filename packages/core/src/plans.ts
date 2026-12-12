// Plans and usage (M6 step 1, D76, D77). The limits themselves live in the database
// (app.plan_limit), which enforces them; this file only reads what it reports and words it.
import { z } from "zod";

export const USAGE_METRICS = ["draft", "ai_edit", "job_read", "deal_share"] as const;
export type UsageMetric = (typeof USAGE_METRICS)[number];
export type PlanName = "free" | "pro";
/** What a refused request ran into: a monthly limit, or a Pro-only feature. */
export type PlanBlock = UsageMetric | "esign";

/** Display prices in US dollars; Paddle holds the real ones (step 2). */
export const PRO_PRICE = { monthly: 12, yearly: 120 } as const;

export const METRIC_LABELS: Record<UsageMetric, string> = {
  draft: "AI drafts",
  ai_edit: "AI edits",
  job_read: "Job reads",
  deal_share: "Shared deal packs",
};

const limit = z.number().int().nullable();
const metrics = z.object({
  draft: limit,
  ai_edit: limit,
  job_read: limit,
  deal_share: limit,
});
const usageSchema = z.object({
  plan: z.enum(["free", "pro"]),
  resets_at: z.string(),
  esign: z.boolean(),
  metrics: z.object({
    draft: z.object({ used: z.number().int(), limit }),
    ai_edit: z.object({ used: z.number().int(), limit }),
    job_read: z.object({ used: z.number().int(), limit }),
    deal_share: z.object({ used: z.number().int(), limit }),
  }),
  plans: z.object({ free: metrics, pro: metrics }),
  // Set once a Paddle subscription exists (M6 step 2).
  billing: z
    .object({
      status: z.string(),
      interval: z.enum(["month", "year"]).nullable(),
      period_end: z.string().nullable(),
      cancel_at: z.string().nullable(),
    })
    .nullish(),
});
export type Usage = z.infer<typeof usageSchema>;

/** Reads what my_usage() returned; null if it isn't the expected shape. */
export function parseUsage(value: unknown): Usage | null {
  const r = usageSchema.safeParse(value);
  return r.success ? r.data : null;
}

/** The limit a database error reports (SQLSTATE AV429, "plan limit: <what>"), or null. */
export function planBlock(error: { code?: string; message?: string } | null): PlanBlock | null {
  if (error?.code !== "AV429") return null;
  const what = /plan limit: (\w+)/.exec(error.message ?? "")?.[1];
  return what === "esign" || USAGE_METRICS.includes(what as UsageMetric)
    ? (what as PlanBlock)
    : null;
}

/** First day of next month in UTC, when counters start again, as "1 January". */
export function resetDay(now = new Date()): string {
  const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  return next.toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" });
}

const USED_UP: Record<UsageMetric, string> = {
  draft: "You've used this month's AI drafts",
  ai_edit: "You've used this month's AI edits",
  job_read: "You've used this month's job reads",
  deal_share: "You've shared this month's deal packs",
};

/** What to tell the user when a request hits a limit. */
export function blockMessage(block: PlanBlock, plan: PlanName = "free", now = new Date()): string {
  if (block === "esign") {
    return "Sharing a contract to sign online is part of Pro.";
  }
  const more = plan === "free" ? " Pro has much more." : "";
  return `${USED_UP[block]}. They start again on ${resetDay(now)}.${more}`;
}

/** "3 of 10" or "3" when unlimited. */
export function usedOf(used: number, max: number | null): string {
  return max === null
    ? `${String(used)}, no limit`
    : `${used.toLocaleString("en")} of ${max.toLocaleString("en")}`;
}
