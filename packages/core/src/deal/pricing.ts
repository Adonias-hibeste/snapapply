import type { Adjustment, Deal, LineItem } from "./deal.js";
import { FULL_BP, money, mulDiv, percentOf, sub, sum, type Money } from "./money.js";

export interface Totals {
  /** Required items only. */
  base: Money;
  /** Selected add-ons. */
  addOns: Money;
  subtotal: Money;
  discount: Money;
  taxable: Money;
  tax: Money;
  total: Money;
  deposit: Money;
  balance: Money;
}

/** One line: unit price times quantity, rounded once. */
export const lineAmount = (item: LineItem, currency: Deal["currency"]): Money =>
  money(mulDiv(item.unitPrice, BigInt(item.quantityMilli), 1000n), currency);

/** A percent or amount adjustment against a base, never more than the base itself. */
function adjustment(a: Adjustment | null, base: Money): Money {
  if (!a) return money(0n, base.currency);
  const value =
    a.kind === "percent"
      ? percentOf(base, Math.min(a.bp, FULL_BP))
      : money(a.amount, base.currency);
  if (value.amount < 0n) return money(0n, base.currency);
  return value.amount > base.amount ? base : value;
}

/** Totals in order: items, add-ons, discount, tax on what is left, deposit from the total. */
export function totals(deal: Deal): Totals {
  const c = deal.currency;
  const counted = deal.items.filter((i) => !i.optional || i.selected);
  const base = sum(
    counted.filter((i) => !i.optional).map((i) => lineAmount(i, c)),
    c,
  );
  const addOns = sum(
    counted.filter((i) => i.optional).map((i) => lineAmount(i, c)),
    c,
  );
  const subtotal = sum([base, addOns], c);
  const discount = adjustment(deal.discount, subtotal);
  const taxable = sub(subtotal, discount);
  const tax = deal.tax ? percentOf(taxable, deal.tax.bp) : money(0n, c);
  const total = sum([taxable, tax], c);
  const deposit = adjustment(deal.deposit, total);
  return {
    base,
    addOns,
    subtotal,
    discount,
    taxable,
    tax,
    total,
    deposit,
    balance: sub(total, deposit),
  };
}
