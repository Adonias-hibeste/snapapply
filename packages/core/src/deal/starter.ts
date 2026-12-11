import { termsSchema, type Deal } from "./deal.js";
import { CURRENCIES, type Currency } from "./money.js";
import { addDays } from "./timeline.js";

export interface StarterInput {
  contact: string | null;
  company: string | null;
  title: string | null;
  // The job's budget columns, amounts in cents.
  budget: {
    type: string | null;
    minMinor: number | null;
    maxMinor: number | null;
    currency: string | null;
  };
  /** From the user's profile, used when the post gives none. */
  profile?: { currency: string | null; hourlyRateMinor: number | null; name?: string | null };
  /** Today, YYYY-MM-DD, in the user's time zone. */
  today: string;
  /** How the client pays, from the user's last deal, so they write it once. */
  paymentInstructions?: string | null;
  newId: () => string;
}

/**
 * A first deal from the job: the client from the post, its budget as one line (hourly budgets
 * as hours at the top rate, 0 hours until the user fills them in), a 30% deposit, and two
 * milestones. Everything is a starting point the user edits.
 */
export function starterDeal(input: StarterInput): Deal {
  const id = input.newId;
  const known = (c: string | null | undefined): c is Currency =>
    (CURRENCIES as readonly string[]).includes(c ?? "");
  const fromPost = known(input.budget.currency);
  const currency: Currency = fromPost
    ? (input.budget.currency as Currency)
    : known(input.profile?.currency)
      ? input.profile.currency
      : "USD";
  const hourly = input.budget.type === "hourly";
  // The user's own rate only when it is in the deal's currency.
  const ownRate = input.profile?.currency === currency ? input.profile.hourlyRateMinor : null;
  const top = input.budget.maxMinor ?? input.budget.minMinor ?? (hourly ? ownRate : null);
  const m1 = id();
  const m2 = id();
  return {
    currency,
    client: { name: input.contact ?? "", company: input.company },
    items: [
      {
        id: id(),
        label: hourly ? "Development hours" : (input.title ?? "Project"),
        quantityMilli: hourly ? 0 : 1000,
        unitPrice: BigInt(top ?? 0),
        optional: false,
        selected: true,
      },
    ],
    discount: null,
    tax: null,
    deposit: { kind: "percent", bp: 3000 },
    schedule: [
      { id: id(), label: "Deposit", bp: 3000, due: { kind: "on_signing" } },
      {
        id: id(),
        label: "First delivery",
        bp: 4000,
        due: { kind: "on_milestone", milestoneId: m1 },
      },
      {
        id: id(),
        label: "Final delivery",
        bp: 3000,
        due: { kind: "on_milestone", milestoneId: m2 },
      },
    ],
    milestones: [
      {
        id: m1,
        title: "First delivery",
        durationDays: 14,
        reviewDays: 3,
        lagDays: 0,
        dependsOn: [],
      },
      {
        id: m2,
        title: "Final delivery",
        durationDays: 14,
        reviewDays: 3,
        lagDays: 0,
        dependsOn: [m1],
      },
    ],
    startDate: addDays(input.today, 7),
    deadline: null,
    dismissed: [],
    payment: { instructions: input.paymentInstructions?.trim() ?? "" },
    terms: termsSchema.parse({
      providerName: input.profile?.name?.trim() ?? "",
      hourlyRate: ownRate,
    }),
  };
}

/** The deal as JSON: bigints become strings, which `dealSchema` reads back. */
export const dealToJson = (deal: Deal): unknown =>
  JSON.parse(
    JSON.stringify(deal, (_, value: unknown) =>
      typeof value === "bigint" ? value.toString() : value,
    ),
  );
