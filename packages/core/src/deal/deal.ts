/** The structured data of a deal pack: one source of truth that every document reads from. */
import { z } from "zod";
import { bpSchema, currencySchema, minorSchema } from "./money.js";

const id = z.string().min(1).max(64);
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const lineItemSchema = z.object({
  id,
  label: z.string().max(200),
  /** Thousandths of a unit, so 1.5 hours is 1500. */
  quantityMilli: z.number().int().min(0).max(1_000_000_000),
  unitPrice: minorSchema,
  /** An add-on the client may pick; counted only when selected. */
  optional: z.boolean().default(false),
  selected: z.boolean().default(true),
});

export const adjustmentSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("percent"), bp: bpSchema }),
  z.object({ kind: z.literal("amount"), amount: minorSchema }),
]);

export const milestoneSchema = z.object({
  id,
  title: z.string().max(200),
  durationDays: z.number().int().min(0).max(3650),
  /** Days the client has to review before the next step can start. */
  reviewDays: z.number().int().min(0).max(365).default(0),
  /** Extra days before this starts, after what it depends on. Moving a milestone changes this. */
  lagDays: z.number().int().min(0).max(3650).default(0),
  dependsOn: z.array(id).max(20).default([]),
});

export const paymentStepSchema = z.object({
  id,
  label: z.string().max(200),
  bp: bpSchema,
  due: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("on_signing") }),
    z.object({ kind: z.literal("on_milestone"), milestoneId: id }),
    z.object({ kind: z.literal("on_date"), date: isoDate }),
  ]),
});

/** Values the contract reads (M5 step 4). Empty text shows as "[ADD: …]" in the document. */
export const termsSchema = z.object({
  /** The user's name or business as it should appear in the contract. */
  providerName: z.string().max(200).default(""),
  /** A country or state, like "England and Wales". */
  governingLaw: z.string().max(200).default(""),
  paymentDays: z.number().int().min(0).max(365).default(14),
  revisionRounds: z.number().int().min(0).max(20).default(2),
  noticeDays: z.number().int().min(0).max(365).default(14),
  hourlyRate: minorSchema.nullable().default(null),
  /** Hours reserved each month on a retainer. */
  retainerHours: z.number().int().min(1).max(744).nullable().default(null),
  confidentialityYears: z.number().int().min(1).max(20).default(2),
});

export const dealSchema = z.object({
  currency: currencySchema,
  client: z.object({
    name: z.string().max(200),
    company: z.string().max(200).nullable().default(null),
  }),
  items: z.array(lineItemSchema).max(100),
  discount: adjustmentSchema.nullable().default(null),
  tax: z
    .object({ label: z.string().max(60), bp: bpSchema })
    .nullable()
    .default(null),
  deposit: adjustmentSchema.nullable().default(null),
  schedule: z.array(paymentStepSchema).max(24),
  milestones: z.array(milestoneSchema).max(50),
  startDate: isoDate,
  deadline: isoDate.nullable().default(null),
  // Deals saved before contracts existed have no terms: they get the defaults.
  terms: termsSchema.prefault({}),
  /**
   * How the client pays (M5 step 10), in the user's words: bank details, a payment link. Shown to
   * the client with the deposit due; never sent to the AI. Deals saved before have none.
   */
  payment: z.object({ instructions: z.string().max(1500).default("") }).prefault({}),
  /** Smart suggestions the user dismissed, by id, so they stay gone. */
  dismissed: z.array(z.string().min(1).max(40)).max(50).default([]),
});

export type LineItem = z.infer<typeof lineItemSchema>;
export type Adjustment = z.infer<typeof adjustmentSchema>;
export type Milestone = z.infer<typeof milestoneSchema>;
export type PaymentStep = z.infer<typeof paymentStepSchema>;
export type Terms = z.infer<typeof termsSchema>;
export type Deal = z.infer<typeof dealSchema>;
