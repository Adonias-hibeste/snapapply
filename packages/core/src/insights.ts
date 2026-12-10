/**
 * Insights for the Stats page (M4 step 4): rates over applications that were sent, broken down
 * by job type, platform, budget band and message length, and tips that only appear when both
 * sides of a comparison have enough data. Every number carries its sample size.
 */

export interface InsightRow {
  /** When it was marked sent; rows never sent are left out by the caller. */
  sentAt: string;
  /** Stages it has ever been in, from its history, including the current one. */
  reached: string[];
  /** When it first reached replied, interview or won, if it did. */
  repliedAt: string | null;
  title: string | null;
  channel: string;
  budget: { type: string | null; min: number | null; max: number | null; currency: string | null };
  /** Words in the message that was sent. */
  words: number | null;
}

export interface Rate {
  /** Numerator and sample size; value is null when n is 0. */
  count: number;
  n: number;
  value: number | null;
}

export interface Group {
  label: string;
  sent: number;
  viewed: Rate;
  replied: Rate;
  won: Rate;
}

export interface Breakdown {
  key: "type" | "platform" | "budget" | "length";
  title: string;
  groups: Group[];
}

export interface Tip {
  text: string;
  /** Sample sizes behind it, shown with the tip. */
  n: { group: number; rest: number };
}

export interface Insights {
  sent: number;
  viewed: Rate;
  replied: Rate;
  won: Rate;
  /** Median days from sent to the first reply, over those that got one. */
  daysToReply: { median: number | null; n: number };
  breakdowns: Breakdown[];
  tips: Tip[];
}

/** Below this, a group is shown but never turned into a tip. */
export const MIN_SAMPLE = 10;
/** A tip needs at least this gap in rate, in points. */
const MIN_GAP = 0.1;

const REPLIED = new Set(["replied", "interview", "won"]);
const VIEWED = new Set(["viewed", ...REPLIED]);

const rate = (count: number, n: number): Rate => ({ count, n, value: n ? count / n : null });

/** A job's broad kind, from words in its title. */
export function jobType(title: string | null): string {
  const t = (title ?? "").toLowerCase();
  if (/\b(flutter|react native|ios|android|kotlin|swift|mobile|dart|expo)\b/.test(t))
    return "Mobile";
  if (/\b(full[- ]?stack)\b/.test(t)) return "Full stack";
  if (/\b(backend|back[- ]end|api|node|django|rails|supabase|firebase|server)\b/.test(t))
    return "Backend";
  if (/\b(frontend|front[- ]end|react|vue|next\.?js|web|website|landing)\b/.test(t)) return "Web";
  if (/\b(design|designer|ui|ux|figma|screenshots?)\b/.test(t)) return "Design";
  return "Other";
}

/** Budget bands in the job's own currency; other currencies are not mixed in. */
export function budgetBand(b: InsightRow["budget"]): string {
  const amount = b.max ?? b.min;
  if (amount === null || !b.type || b.type === "unknown") return "No budget";
  if (b.currency && b.currency !== "USD") return "Other currency";
  if (b.type === "hourly") return amount < 25 ? "Under $25/h" : amount < 50 ? "$25–50/h" : "$50+/h";
  return amount < 500 ? "Under $500" : amount < 2000 ? "$500–2,000" : "$2,000+";
}

export function lengthBand(words: number | null): string {
  if (words === null) return "Unknown";
  if (words < 80) return "Under 80 words";
  if (words < 150) return "80–150 words";
  if (words < 250) return "150–250 words";
  return "250+ words";
}

const ORDER: Record<Breakdown["key"], string[]> = {
  type: [],
  platform: [],
  budget: ["Under $25/h", "$25–50/h", "$50+/h", "Under $500", "$500–2,000", "$2,000+"],
  length: ["Under 80 words", "80–150 words", "150–250 words", "250+ words"],
};

function group(label: string, rows: InsightRow[]): Group {
  const has = (set: Set<string>) => rows.filter((r) => r.reached.some((s) => set.has(s))).length;
  return {
    label,
    sent: rows.length,
    viewed: rate(has(VIEWED), rows.length),
    replied: rate(has(REPLIED), rows.length),
    won: rate(rows.filter((r) => r.reached.includes("won")).length, rows.length),
  };
}

function breakdown(
  key: Breakdown["key"],
  title: string,
  rows: InsightRow[],
  by: (r: InsightRow) => string,
): Breakdown {
  const buckets = new Map<string, InsightRow[]>();
  for (const r of rows) buckets.set(by(r), [...(buckets.get(by(r)) ?? []), r]);
  const order = ORDER[key];
  const rank = (l: string) => (order.includes(l) ? order.indexOf(l) : order.length);
  return {
    key,
    title,
    groups: [...buckets]
      .map(([label, list]) => group(label, list))
      // Fixed bands keep their order; the rest go by size. Unknowns go last.
      .sort(
        (a, b) =>
          Number(/^(No budget|Unknown|Other)/.test(a.label)) -
            Number(/^(No budget|Unknown|Other)/.test(b.label)) ||
          rank(a.label) - rank(b.label) ||
          b.sent - a.sent,
      ),
  };
}

const pct = (v: number) => `${String(Math.round(v * 100))}%`;

/**
 * One tip per breakdown at most: the group whose reply rate (or win rate, when replies are
 * even) differs most from all the others, if both sides have MIN_SAMPLE sent and the gap is at
 * least MIN_GAP. Unknown groups are never the subject of a tip.
 */
function tipFor(b: Breakdown, rows: InsightRow[], by: (r: InsightRow) => string): Tip | null {
  let best: { tip: Tip; gap: number } | null = null;
  for (const g of b.groups) {
    if (/^(No budget|Unknown|Other)/.test(g.label)) continue;
    const rest = group(
      "rest",
      rows.filter((r) => by(r) !== g.label),
    );
    if (g.sent < MIN_SAMPLE || rest.sent < MIN_SAMPLE) continue;
    for (const metric of ["replied", "won"] as const) {
      const mine = g[metric].value ?? 0;
      const theirs = rest[metric].value ?? 0;
      const gap = Math.abs(mine - theirs);
      if (gap < MIN_GAP) continue;
      // On a tie, the group that does better makes the clearer tip.
      if (best && (gap < best.gap - 1e-9 || (Math.abs(gap - best.gap) < 1e-9 && mine < theirs)))
        continue;
      const what = metric === "replied" ? "Replies" : "Wins";
      const subject =
        b.key === "platform"
          ? `on ${g.label}`
          : b.key === "length"
            ? `with messages of ${g.label.toLowerCase()}`
            : b.key === "budget"
              ? `on ${g.label} jobs`
              : `on ${g.label.toLowerCase()} jobs`;
      best = {
        gap,
        tip: {
          text: `${what} come ${mine > theirs ? "more" : "less"} often ${subject}: ${pct(mine)} of ${String(g.sent)} sent, against ${pct(theirs)} of ${String(rest.sent)} for the rest.`,
          n: { group: g.sent, rest: rest.sent },
        },
      };
    }
  }
  return best?.tip ?? null;
}

function median(values: number[]): number | null {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? (s[mid] ?? null) : ((s[mid - 1] ?? 0) + (s[mid] ?? 0)) / 2;
}

export function insights(rows: InsightRow[], platformLabel = (c: string) => c): Insights {
  const whole = group("all", rows);
  const dims: [Breakdown["key"], string, (r: InsightRow) => string][] = [
    ["type", "Job type", (r) => jobType(r.title)],
    ["platform", "Platform", (r) => platformLabel(r.channel)],
    ["budget", "Budget", (r) => budgetBand(r.budget)],
    ["length", "Message length", (r) => lengthBand(r.words)],
  ];
  const breakdowns = dims.map(([key, title, by]) => breakdown(key, title, rows, by));
  const days = rows
    .filter((r) => r.repliedAt)
    .map((r) => (Date.parse(r.repliedAt ?? "") - Date.parse(r.sentAt)) / 86_400_000)
    .filter((d) => d >= 0);
  return {
    sent: rows.length,
    viewed: whole.viewed,
    replied: whole.replied,
    won: whole.won,
    daysToReply: { median: median(days), n: days.length },
    breakdowns,
    tips: dims
      .map(([, , by], i) => {
        const b = breakdowns[i];
        return b ? tipFor(b, rows, by) : null;
      })
      .filter((t): t is Tip => t !== null),
  };
}
