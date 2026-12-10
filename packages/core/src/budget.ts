import { CURRENCIES as DEAL_CURRENCIES } from "./deal/money.js";
/**
 * Turns the pay or budget text copied from a post ("$30–45/hr", "Budget: 1,500 USD",
 * "€4k per month") into numbers. The model only copies the text; the amounts come from here, so
 * a misread number cannot be invented, only mis-copied, and the quote is kept to check it.
 */

export type BudgetType = "fixed" | "hourly" | "unknown";

export interface Budget {
  type: BudgetType;
  /** In major units (dollars, not cents). */
  min: number | null;
  max: number | null;
  /** ISO code, only from the list the database accepts; null when the post shows none. */
  currency: string | null;
}

/** The currencies jobs.budget_currency accepts. */
// The currencies the jobs table accepts (domain currency_code), shared with deal packs.
export const CURRENCIES: readonly string[] = DEAL_CURRENCIES;

const SYMBOLS: [RegExp, string][] = [
  [/\b(?:CA\$|C\$|CAD)/i, "CAD"],
  [/\b(?:AU\$|A\$|AUD)/i, "AUD"],
  [/(?:US\$|\bUSD\b|\$|\bdollars?\b)/i, "USD"],
  [/(?:€|\bEUR\b|\beuros?\b)/i, "EUR"],
  [/(?:£|\bGBP\b|\bpounds?\b)/i, "GBP"],
  [/(?:\bETB\b|\bbirr\b)/i, "ETB"],
  [/(?:₦|\bNGN\b|\bnaira\b)/i, "NGN"],
  [/(?:\bKES\b|\bKSh\b)/i, "KES"],
  [/(?:₹|\bINR\b|\brupees?\b)/i, "INR"],
  [/\bPKR\b/i, "PKR"],
];

const HOURLY = /(\/\s*(?:h|hr|hrs|hour)\b|\bper hour\b|\ban hour\b|\bhourly\b|\bp\/h\b)/i;
const PERIOD =
  /(\/\s*(?:mo|month|yr|year|week|wk|day)\b|\bper (?:month|year|annum|week|day)\b|\bmonthly\b|\bannual(?:ly)?\b|\bsalary\b|\bweekly\b|\bdaily\b)/i;
const FIXED = /\b(fixed|project|budget|total|flat)\b/i;
const CURRENCY_BEFORE = /([$€£₦₹]|\b(?:USD|EUR|GBP|CAD|AUD|ETB|NGN|KES|INR|PKR|KSh|Rs\.?))\s*$/i;
const CURRENCY_AFTER =
  /^\s*([$€£]|\b(?:USD|EUR|GBP|CAD|AUD|ETB|NGN|KES|INR|PKR|birr|dollars?|euros?)\b)/i;
const RANGE = /^\s*(?:-|–|—|to)\s*[$€£]?\s*$/i;
// 1,500 · 1500.50 · 4k · 1.2k
const AMOUNT = /(\d{1,3}(?:[,\s]\d{3})+|\d+(?:\.\d+)?)\s*(k)?\b/gi;

export function parseBudget(quote: string | null | undefined): Budget | null {
  const text = quote?.trim();
  if (!text || text.length > 200) return null;
  const currency = SYMBOLS.find(([re]) => re.test(text))?.[1] ?? null;
  // A plain 2026 with no currency anywhere is a year ("start in 2027"), not pay.
  const isYear = (raw: string) => !currency && /^(19|20)\d\d$/.test(raw);
  const found = [...text.matchAll(AMOUNT)]
    .filter((m) => !isYear((m[1] ?? "") + (m[2] ?? "")))
    .map((m) => {
      const n = Number((m[1] ?? "").replace(/[,\s]/g, ""));
      const start = m.index;
      return { n: m[2] ? n * 1000 : n, start, end: start + m[0].trimEnd().length };
    })
    .filter((a) => Number.isFinite(a.n) && a.n > 0);
  // In a longer line ("200 products ... Budget: $5"), only amounts next to a currency are pay,
  // with the far end of a range ("$30-45") counted too.
  const near = (a: { start: number; end: number }) =>
    CURRENCY_BEFORE.test(text.slice(Math.max(0, a.start - 4), a.start)) ||
    CURRENCY_AFTER.test(text.slice(a.end, a.end + 8));
  const anchored = found.filter((a, i) => {
    if (near(a)) return true;
    const prev = found[i - 1];
    const next = found[i + 1];
    return (
      (prev !== undefined && near(prev) && RANGE.test(text.slice(prev.end, a.start))) ||
      (next !== undefined && near(next) && RANGE.test(text.slice(a.end, next.start)))
    );
  });
  const amounts = (anchored.length ? anchored : found).map((a) => a.n);
  if (!amounts.length) return null;
  const type: BudgetType = HOURLY.test(text)
    ? "hourly"
    : PERIOD.test(text)
      ? "unknown"
      : currency || FIXED.test(text)
        ? "fixed"
        : "unknown";
  const [a, b] = amounts;
  const min = Math.min(a ?? 0, b ?? a ?? 0);
  const max = Math.max(a ?? 0, b ?? a ?? 0);
  return { type, min: amounts.length > 1 ? min : null, max, currency };
}
