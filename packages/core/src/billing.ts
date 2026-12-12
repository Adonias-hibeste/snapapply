// Paddle Billing (M6 step 2, ADR 0008, D78): webhook signatures and the subscription fields we
// keep. Plain functions, so the web route and the tests share them.
import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";

/** How old a signed delivery may be. Paddle's own libraries allow 5 s; a little more for clocks. */
export const SIGNATURE_TOLERANCE_S = 60;

/**
 * Checks a `Paddle-Signature` header (`ts=<unix seconds>;h1=<hex>`): HMAC-SHA256 with the
 * endpoint secret over `<ts>:<raw body>`, compared in constant time, and not too old.
 */
export function verifyPaddleSignature(
  header: string | null,
  rawBody: string,
  secret: string,
  now = Date.now(),
): boolean {
  if (!header || !secret) return false;
  const parts = new Map<string, string[]>();
  for (const piece of header.split(";")) {
    const [k, v] = piece.split("=", 2);
    if (!k || !v) continue;
    parts.set(k.trim(), [...(parts.get(k.trim()) ?? []), v.trim()]);
  }
  const ts = parts.get("ts")?.[0];
  const sigs = parts.get("h1") ?? [];
  if (!ts || !/^\d+$/.test(ts) || !sigs.length) return false;
  if (Math.abs(now / 1000 - Number(ts)) > SIGNATURE_TOLERANCE_S) return false;
  const expected = createHmac("sha256", secret).update(`${ts}:${rawBody}`).digest();
  // Paddle may send more than one h1 while a secret is being rotated.
  return sigs.some((h) => {
    if (!/^[0-9a-f]{64}$/.test(h)) return false;
    return timingSafeEqual(Buffer.from(h, "hex"), expected);
  });
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const subscriptionSchema = z.object({
  id: z.string().regex(/^sub_[a-z0-9]+$/),
  status: z.enum(["active", "trialing", "past_due", "paused", "canceled"]),
  customer_id: z.string().regex(/^ctm_[a-z0-9]+$/),
  updated_at: z.string(),
  custom_data: z.record(z.string(), z.unknown()).nullish(),
  current_billing_period: z.object({ ends_at: z.string() }).nullish(),
  billing_cycle: z.object({ interval: z.string() }).nullish(),
  scheduled_change: z.object({ action: z.string(), effective_at: z.string() }).nullish(),
  items: z.array(z.object({ price: z.object({ id: z.string() }) })).min(1),
});

/** What apply_paddle_subscription() needs from a Paddle subscription. */
export interface PaddleSubscription {
  workspaceId: string | null;
  subscriptionId: string;
  customerId: string;
  status: "active" | "trialing" | "past_due" | "paused" | "canceled";
  priceId: string;
  interval: "month" | "year" | null;
  periodEnd: string | null;
  cancelAt: string | null;
  updatedAt: string;
}

/** Reads a subscription from a webhook's `data` or the API; null if it isn't one. */
export function parsePaddleSubscription(data: unknown): PaddleSubscription | null {
  const r = subscriptionSchema.safeParse(data);
  if (!r.success) return null;
  const s = r.data;
  const ws = s.custom_data?.workspace_id;
  const interval = s.billing_cycle?.interval;
  const price = s.items[0]?.price.id ?? "";
  if (!/^pri_[a-z0-9]+$/.test(price)) return null;
  return {
    workspaceId: typeof ws === "string" && UUID.test(ws) ? ws : null,
    subscriptionId: s.id,
    customerId: s.customer_id,
    status: s.status,
    priceId: price,
    interval: interval === "month" || interval === "year" ? interval : null,
    periodEnd: s.current_billing_period?.ends_at ?? null,
    cancelAt: s.scheduled_change?.action === "cancel" ? s.scheduled_change.effective_at : null,
    updatedAt: s.updated_at,
  };
}

const envelopeSchema = z.object({
  event_id: z.string().regex(/^evt_[a-z0-9]+$/),
  event_type: z.string().max(80),
  occurred_at: z.string(),
  data: z.unknown(),
});
export type PaddleEvent = z.infer<typeof envelopeSchema>;

export function parsePaddleEvent(body: string): PaddleEvent | null {
  try {
    const r = envelopeSchema.safeParse(JSON.parse(body));
    return r.success ? r.data : null;
  } catch {
    return null;
  }
}

/** Events that carry a subscription we copy; the rest are acknowledged and ignored. */
export const isSubscriptionEvent = (type: string): boolean => type.startsWith("subscription.");
