import { dealSchema, type Deal } from "./deal.js";

/** A small valid deal for tests: $4,000 of work, 30% deposit, two milestones. */
export function testDeal(overrides: Partial<Deal> = {}): Deal {
  return dealSchema.parse({
    currency: "USD",
    client: { name: "Mara Ortiz", company: "Harbor Clinics" },
    items: [
      { id: "i1", label: "Booking app", quantityMilli: 1000, unitPrice: 300_000 },
      { id: "i2", label: "Admin panel", quantityMilli: 20_000, unitPrice: 5_000 },
      {
        id: "a1",
        label: "Push notifications",
        quantityMilli: 1000,
        unitPrice: 50_000,
        optional: true,
        selected: false,
      },
    ],
    deposit: { kind: "percent", bp: 3000 },
    schedule: [
      { id: "p1", label: "Deposit", bp: 3000, due: { kind: "on_signing" } },
      { id: "p2", label: "Beta", bp: 4000, due: { kind: "on_milestone", milestoneId: "m1" } },
      { id: "p3", label: "Launch", bp: 3000, due: { kind: "on_milestone", milestoneId: "m2" } },
    ],
    milestones: [
      { id: "m1", title: "Beta", durationDays: 20, reviewDays: 3 },
      { id: "m2", title: "Launch", durationDays: 10, reviewDays: 2, dependsOn: ["m1"] },
    ],
    startDate: "2027-01-04",
    payment: { instructions: "Bank transfer, details on the invoice." },
    deadline: "2027-03-01",
    ...overrides,
  });
}

/** The row at an index, failing the test if it isn't there. */
export function nth<T>(list: T[], i: number): T {
  const row = list[i];
  if (row === undefined) throw new Error(`no row ${String(i)}`);
  return row;
}
