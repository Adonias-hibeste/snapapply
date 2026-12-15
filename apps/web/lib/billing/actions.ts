"use server";

import { revalidatePath } from "next/cache";
import { parsePaddleSubscription } from "@applyvue/core/billing";
import { env } from "../env";
import { requireWorkspace } from "../library/workspace";
import { createProTransaction, getSubscription, getTransaction, portalUrl } from "./paddle";
import { billingIds, saveSubscription } from "./sync";
import { DEMO_REFUSAL } from "@/lib/demo/guard";
import { demoSession } from "@/lib/demo/session";

export type CheckoutStart =
  | { ok: true; transactionId: string; token: string; sandbox: boolean; email: string | null }
  | { ok: false; error: string };

/** Opens a Pro checkout for the user's workspace (M6 step 2). */
// The browser can send anything to a server action, so the period is checked here.
export async function startCheckout(interval: string): Promise<CheckoutStart> {
  if (await demoSession()) return { ok: false, error: DEMO_REFUSAL };
  if (interval !== "month" && interval !== "year") return { ok: false, error: "Pick a plan." };
  if (!env.billingReady()) return { ok: false, error: "Billing isn't set up on this server yet." };
  const { user, workspaceId } = await requireWorkspace();
  try {
    const transactionId = await createProTransaction(interval, workspaceId);
    return {
      ok: true,
      transactionId,
      token: env.paddleClientToken(),
      sandbox: !env.paddleLive(),
      email: user.email ?? null,
    };
  } catch {
    return { ok: false, error: "Couldn't open checkout. Try again." };
  }
}

export type CheckoutFinish = { ok: true; done: boolean } | { ok: false; error: string };

/**
 * After Paddle.js says the checkout completed: reads the transaction from Paddle and saves the
 * subscription now, so the plan changes without waiting for the webhook. `done: false` while
 * Paddle is still creating the subscription; the browser asks again.
 */
export async function finishCheckout(transactionId: string): Promise<CheckoutFinish> {
  if (!/^txn_[a-z0-9]+$/.test(transactionId)) return { ok: false, error: "Unknown checkout." };
  const { workspaceId } = await requireWorkspace();
  try {
    const txn = await getTransaction(transactionId);
    // Only a checkout this workspace opened.
    if (txn.custom_data?.workspace_id !== workspaceId) {
      return { ok: false, error: "Unknown checkout." };
    }
    if (!txn.subscription_id) return { ok: true, done: false };
    const sub = parsePaddleSubscription(await getSubscription(txn.subscription_id));
    if (!sub) return { ok: true, done: false };
    await saveSubscription({ ...sub, workspaceId });
    revalidatePath("/app/settings");
    return { ok: true, done: true };
  } catch {
    return { ok: false, error: "Couldn't check the payment yet. Reload in a minute." };
  }
}

/** A link to Paddle's portal to change the card, see invoices or cancel. */
export async function billingPortal(): Promise<
  { ok: true; url: string } | { ok: false; error: string }
> {
  if (await demoSession()) return { ok: false, error: DEMO_REFUSAL };
  if (!env.billingReady()) return { ok: false, error: "Billing isn't set up on this server yet." };
  const { workspaceId } = await requireWorkspace();
  const ids = await billingIds(workspaceId);
  if (!ids) return { ok: false, error: "There is no subscription to manage." };
  try {
    return { ok: true, url: await portalUrl(ids.customerId, ids.subscriptionId) };
  } catch {
    return { ok: false, error: "Couldn't open billing. Try again." };
  }
}
