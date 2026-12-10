import { describe, expect, it } from "vitest";
import { parseBudget } from "./budget.js";

describe("parseBudget", () => {
  it.each([
    ["$30-45/hr", { type: "hourly", min: 30, max: 45, currency: "USD" }],
    ["Budget: $1,500", { type: "fixed", min: null, max: 1500, currency: "USD" }],
    ["Fixed price: 800 EUR", { type: "fixed", min: null, max: 800, currency: "EUR" }],
    ["£40 per hour", { type: "hourly", min: null, max: 40, currency: "GBP" }],
    ["€4k per month", { type: "unknown", min: null, max: 4000, currency: "EUR" }],
    ["Hourly: 25 to 35 USD", { type: "hourly", min: 25, max: 35, currency: "USD" }],
    ["CA$2,000 - 3,500 project", { type: "fixed", min: 2000, max: 3500, currency: "CAD" }],
    ["15,000 birr", { type: "fixed", min: null, max: 15000, currency: "ETB" }],
    ["Budget 500", { type: "fixed", min: null, max: 500, currency: null }],
    [
      "Theme, 200 products, payments, shipping rules. Budget: $5 total.",
      { type: "fixed", min: null, max: 5, currency: "USD" },
    ],
    ["Need 3 screens, $1.2k fixed", { type: "fixed", min: null, max: 1200, currency: "USD" }],
  ])("%s", (quote, expected) => {
    expect(parseBudget(quote)).toEqual(expected);
  });

  it("finds nothing where there is no amount", () => {
    expect(parseBudget("Competitive pay")).toBeNull();
    expect(parseBudget("Budget: negotiable")).toBeNull();
    expect(parseBudget(null)).toBeNull();
    expect(parseBudget("Start in 2027")).toBeNull();
  });
});
