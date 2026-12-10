import { describe, expect, it } from "vitest";
import type { Money } from "./money.js";
import { lineAmount, totals } from "./pricing.js";
import { nth, testDeal } from "./testDeal.js";

const amounts = (t: ReturnType<typeof totals>) =>
  Object.fromEntries(Object.entries(t).map(([k, v]: [string, Money]) => [k, v.amount]));

describe("totals", () => {
  it("adds items, skips unselected add-ons and takes the deposit from the total", () => {
    expect(amounts(totals(testDeal()))).toEqual({
      base: 400_000n,
      addOns: 0n,
      subtotal: 400_000n,
      discount: 0n,
      taxable: 400_000n,
      tax: 0n,
      total: 400_000n,
      deposit: 120_000n,
      balance: 280_000n,
    });
  });

  it("counts a selected add-on, then discount, then tax on what is left", () => {
    const deal = testDeal();
    deal.items[2] = { ...nth(deal.items, 2), selected: true };
    const t = totals({
      ...deal,
      discount: { kind: "percent", bp: 1000 },
      tax: { label: "VAT", bp: 1500 },
    });
    expect(t.addOns.amount).toBe(50_000n);
    expect(t.discount.amount).toBe(45_000n);
    expect(t.tax.amount).toBe(60_750n);
    expect(t.total.amount).toBe(465_750n);
  });

  it("never discounts or deposits more than the price", () => {
    const t = totals(
      testDeal({
        discount: { kind: "amount", amount: 900_000n },
        deposit: { kind: "amount", amount: -5n },
      }),
    );
    expect(t.discount.amount).toBe(400_000n);
    expect(t.total.amount).toBe(0n);
    expect(t.deposit.amount).toBe(0n);
    expect(totals(testDeal({ deposit: null })).deposit.amount).toBe(0n);
  });

  it("rounds a fractional quantity once per line", () => {
    const line = {
      id: "x",
      label: "Hours",
      quantityMilli: 1333,
      unitPrice: 4_999n,
      optional: false,
      selected: true,
    };
    expect(lineAmount(line, "USD").amount).toBe(6_664n);
  });
});
