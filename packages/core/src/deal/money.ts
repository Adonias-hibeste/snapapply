/**
 * Money in minor units (cents) as bigint, never floats (ARCHITECTURE "Money"). Percentages are
 * basis points: 10,000 bp = 100%. Rounding happens here only, half away from zero.
 */
import { z } from "zod";

export const CURRENCIES = [
  "USD",
  "EUR",
  "GBP",
  "CAD",
  "AUD",
  "ETB",
  "NGN",
  "KES",
  "INR",
  "PKR",
] as const;
export type Currency = (typeof CURRENCIES)[number];

export interface Money {
  amount: bigint;
  currency: Currency;
}

export const FULL_BP = 10_000;

/** Accepts bigint, an integer, or an integer string (how JSON and Postgres hand bigints over). */
export const minorSchema = z
  .union([z.bigint(), z.number().int(), z.string().regex(/^-?\d{1,18}$/)])
  .transform((v) => BigInt(v));
export const currencySchema = z.enum(CURRENCIES);
export const bpSchema = z.number().int().min(0).max(FULL_BP);

export const money = (amount: bigint | number, currency: Currency): Money => ({
  amount: BigInt(amount),
  currency,
});

function same(a: Money, b: Money): void {
  if (a.currency !== b.currency)
    throw new Error(`currency mismatch: ${a.currency} and ${b.currency}`);
}

export const add = (a: Money, b: Money): Money => (
  same(a, b),
  money(a.amount + b.amount, a.currency)
);
export const sub = (a: Money, b: Money): Money => (
  same(a, b),
  money(a.amount - b.amount, a.currency)
);

export function sum(list: Money[], currency: Currency): Money {
  return list.reduce((acc, m) => add(acc, m), money(0n, currency));
}

/** a * n / d, rounded half away from zero. */
export function mulDiv(a: bigint, n: bigint, d: bigint): bigint {
  if (d === 0n) throw new Error("division by zero");
  const negative = a * n < 0n !== d < 0n;
  const num = (a * n < 0n ? -(a * n) : a * n) * 2n;
  const den = d < 0n ? -d : d;
  const q = (num + den) / (2n * den);
  return negative ? -q : q;
}

/** The share of an amount for some basis points. */
export const percentOf = (m: Money, bp: number): Money =>
  money(mulDiv(m.amount, BigInt(bp), BigInt(FULL_BP)), m.currency);

/**
 * Splits an amount by basis points. Each part is rounded, and the last part takes whatever is
 * left, so the parts always add up to the whole exactly.
 */
export function split(total: Money, bps: number[]): Money[] {
  let used = 0n;
  return bps.map((bp, i) => {
    if (i === bps.length - 1) return money(total.amount - used, total.currency);
    const part = percentOf(total, bp).amount;
    used += part;
    return money(part, total.currency);
  });
}

/** "1,234.50" or "1234.5" in major units to minor units; null when it is not a plain amount. */
export function parseMajor(text: string): bigint | null {
  const clean = text.trim().replace(/,/g, "");
  const m = /^(-)?(\d{1,16})(?:\.(\d{1,2}))?$/.exec(clean);
  if (!m) return null;
  const cents = BigInt(m[2] ?? "0") * 100n + BigInt((m[3] ?? "").padEnd(2, "0") || "0");
  return m[1] ? -cents : cents;
}

/** "$1,234.50" for display. Uses Intl; amounts past 2^53 cents are not expected in a deal. */
export function format(m: Money, locale = "en"): string {
  const major = Number(m.amount) / 100;
  return new Intl.NumberFormat(locale, { style: "currency", currency: m.currency }).format(major);
}
