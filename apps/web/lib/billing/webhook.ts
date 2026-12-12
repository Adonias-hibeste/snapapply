// The Paddle webhook's logic (M6 step 2), apart from the route so it can be tested. Only signed
// deliveries are read. Subscription events update the plan; the event id is recorded after
// that, so a failure is retried by Paddle, and a repeat changes nothing (older data never
// overwrites newer).
import {
  isSubscriptionEvent,
  parsePaddleEvent,
  parsePaddleSubscription,
  verifyPaddleSignature,
  type PaddleSubscription,
} from "@applyvue/core/billing";

export interface WebhookDeps {
  secret: string;
  save: (sub: PaddleSubscription) => Promise<unknown>;
  record: (id: string, type: string, occurredAt: string) => Promise<unknown>;
  now?: number;
}

/** The HTTP status to answer with. */
export async function handlePaddleWebhook(
  raw: string,
  signature: string | null,
  deps: WebhookDeps,
): Promise<number> {
  if (raw.length > 256_000) return 413;
  if (!verifyPaddleSignature(signature, raw, deps.secret, deps.now)) return 401;
  const event = parsePaddleEvent(raw);
  if (!event) return 400;
  if (isSubscriptionEvent(event.event_type)) {
    const sub = parsePaddleSubscription(event.data);
    // A subscription we can't read is acknowledged: retrying would not change it.
    if (sub) await deps.save(sub);
  }
  await deps.record(event.event_id, event.event_type, event.occurred_at);
  return 200;
}
