import { describe, expect, it } from "vitest";
import { check } from "./checker.js";
import { dealSchema } from "./deal.js";
import { dealToJson, starterDeal } from "./starter.js";

let n = 0;
const base = {
  contact: "Mara Ortiz",
  company: "Harbor Clinics",
  title: "Booking app",
  today: "2027-01-01",
  newId: () => `x${String(++n)}`,
};
const fixed = { type: "fixed", minMinor: null, maxMinor: 100_000, currency: "USD" };

describe("starterDeal", () => {
  it("starts a fixed-price deal from the job's budget that passes the checker", () => {
    const deal = starterDeal({
      ...base,
      budget: { type: "fixed", minMinor: null, maxMinor: 300_000, currency: "EUR" },
    });
    expect(deal.currency).toBe("EUR");
    expect(deal.items[0]).toMatchObject({
      label: "Booking app",
      quantityMilli: 1000,
      unitPrice: 300_000n,
    });
    expect(deal.startDate).toBe("2027-01-08");
    const r = check(deal);
    expect(r.ok).toBe(true);
    expect(r.totals.deposit.amount).toBe(90_000n);
  });

  it("starts hourly work at 0 hours, and falls back to USD and a generic label", () => {
    const deal = starterDeal({
      ...base,
      title: null,
      contact: null,
      budget: { type: "hourly", minMinor: 3000, maxMinor: null, currency: "XYZ" },
    });
    expect(deal.currency).toBe("USD");
    expect(deal.items[0]).toMatchObject({
      label: "Development hours",
      quantityMilli: 0,
      unitPrice: 3000n,
    });
    expect(deal.client.name).toBe("");
    const none = starterDeal({
      ...base,
      budget: { type: null, minMinor: null, maxMinor: null, currency: null },
    });
    expect(none.items[0]).toMatchObject({ label: "Booking app", unitPrice: 0n });
  });

  it("uses the profile's currency and rate when the post gives none", () => {
    const profile = { currency: "GBP", hourlyRateMinor: 6000 };
    const deal = starterDeal({
      ...base,
      profile,
      budget: { type: "hourly", minMinor: null, maxMinor: null, currency: null },
    });
    expect(deal.currency).toBe("GBP");
    expect(deal.items[0]?.unitPrice).toBe(6000n);
    const other = starterDeal({
      ...base,
      profile,
      budget: { type: "hourly", minMinor: null, maxMinor: null, currency: "USD" },
    });
    expect(other.items[0]?.unitPrice).toBe(0n);
  });

  it("fills the contract terms from the profile", () => {
    const deal = starterDeal({
      ...base,
      budget: fixed,
      profile: { currency: "USD", hourlyRateMinor: 9000, name: " Sam Lee " },
    });
    expect(deal.terms).toMatchObject({
      providerName: "Sam Lee",
      hourlyRate: 9000n,
      paymentDays: 14,
    });
    expect(starterDeal({ ...base, budget: fixed }).terms).toMatchObject({
      providerName: "",
      hourlyRate: null,
    });
  });

  it("gives deals saved before contracts the default terms", () => {
    const json = dealToJson(starterDeal({ ...base, budget: fixed })) as Record<string, unknown>;
    delete json.terms;
    expect(dealSchema.parse(json).terms).toMatchObject({ revisionRounds: 2, governingLaw: "" });
  });

  it("round-trips through JSON", () => {
    const deal = starterDeal({
      ...base,
      budget: { type: "fixed", minMinor: null, maxMinor: 123_456, currency: "USD" },
    });
    const json = dealToJson(deal);
    expect(JSON.stringify(json)).toContain('"unitPrice":"123456"');
    expect(dealSchema.parse(json)).toEqual(deal);
  });
});
