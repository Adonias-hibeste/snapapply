// Paddle webhooks (M6 step 2); the logic is in lib/billing/webhook.ts.
import { env } from "@/lib/env";
import { recordEvent, saveSubscription } from "@/lib/billing/sync";
import { handlePaddleWebhook } from "@/lib/billing/webhook";

export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  const status = await handlePaddleWebhook(
    await request.text(),
    request.headers.get("paddle-signature"),
    { secret: env.paddleWebhookSecret(), save: saveSubscription, record: recordEvent },
  );
  return new Response(null, { status });
}
