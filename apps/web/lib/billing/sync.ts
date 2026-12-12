// Writes Paddle's subscription into the database (M6 step 2). Users cannot write their own
// plan, so this uses the secret-key client; the lint rule allows this file only.
import "server-only";
import type { PaddleSubscription } from "@applyvue/core/billing";
import { supabaseAdmin } from "../supabase/admin";

export type SaveResult = "saved" | "stale" | "unknown";

export async function saveSubscription(sub: PaddleSubscription): Promise<SaveResult> {
  const { data, error } = await supabaseAdmin().rpc("apply_paddle_subscription", {
    // The generated types say string; null means "find it by the subscription id".
    p_workspace_id: sub.workspaceId as string,
    p_subscription_id: sub.subscriptionId,
    p_customer_id: sub.customerId,
    p_status: sub.status,
    p_price_id: sub.priceId,
    p_interval: sub.interval as string,
    p_period_end: sub.periodEnd as string,
    p_cancel_at: sub.cancelAt as string,
    p_updated_at: sub.updatedAt,
  });
  if (error) throw new Error("could not save the subscription");
  return data as SaveResult;
}

/** Notes a webhook delivery as handled; false if it was handled before. */
export async function recordEvent(id: string, type: string, occurredAt: string): Promise<boolean> {
  const { data, error } = await supabaseAdmin().rpc("record_billing_event", {
    p_event_id: id,
    p_event_type: type,
    p_occurred_at: occurredAt,
  });
  if (error) throw new Error("could not record the billing event");
  return data;
}

/** The ids Paddle needs to open the customer portal for a workspace, or null. */
export async function billingIds(
  workspaceId: string,
): Promise<{ customerId: string; subscriptionId: string } | null> {
  const { data } = await supabaseAdmin()
    .from("subscriptions")
    .select("paddle_customer_id, paddle_subscription_id")
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  return data?.paddle_customer_id && data.paddle_subscription_id
    ? { customerId: data.paddle_customer_id, subscriptionId: data.paddle_subscription_id }
    : null;
}
