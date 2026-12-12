// The few Paddle API calls we make (M6 step 2), from the server only: Paddle refuses API calls
// from browsers, and the key must never reach one.
import "server-only";
import { env } from "../env";

const base = () => (env.paddleLive() ? "https://api.paddle.com" : "https://sandbox-api.paddle.com");

async function call<T>(path: string, init?: { method: "POST"; body: unknown }): Promise<T> {
  const res = await fetch(`${base()}${path}`, {
    method: init?.method ?? "GET",
    headers: {
      authorization: `Bearer ${env.paddleApiKey()}`,
      "content-type": "application/json",
    },
    ...(init ? { body: JSON.stringify(init.body) } : {}),
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Paddle ${path.split("/")[1] ?? ""} answered ${String(res.status)}`);
  return ((await res.json()) as { data: T }).data;
}

/**
 * A transaction for Pro, opened by Paddle.js. The workspace goes in custom_data from here, not
 * from the browser, and Paddle copies it onto the subscription.
 */
export async function createProTransaction(
  interval: "month" | "year",
  workspaceId: string,
): Promise<string> {
  const t = await call<{ id: string }>("/transactions", {
    method: "POST",
    body: {
      items: [{ price_id: env.paddlePrice(interval), quantity: 1 }],
      custom_data: { workspace_id: workspaceId },
    },
  });
  return t.id;
}

export interface PaddleTransaction {
  id: string;
  status: string;
  subscription_id: string | null;
  custom_data: Record<string, unknown> | null;
}

export const getTransaction = (id: string) =>
  call<PaddleTransaction>(`/transactions/${encodeURIComponent(id)}`);

export const getSubscription = (id: string) =>
  call<unknown>(`/subscriptions/${encodeURIComponent(id)}`);

/** A signed link to Paddle's customer portal: payment method, invoices, cancel. */
export async function portalUrl(customerId: string, subscriptionId: string): Promise<string> {
  const s = await call<{ urls: { general: { overview: string } } }>(
    `/customers/${encodeURIComponent(customerId)}/portal-sessions`,
    { method: "POST", body: { subscription_ids: [subscriptionId] } },
  );
  return s.urls.general.overview;
}

/** Cancels a subscription at once (account deletion, M6 step 5). */
export async function cancelSubscriptionNow(subscriptionId: string): Promise<void> {
  await call<unknown>(`/subscriptions/${encodeURIComponent(subscriptionId)}/cancel`, {
    method: "POST",
    body: { effective_from: "immediately" },
  });
}
