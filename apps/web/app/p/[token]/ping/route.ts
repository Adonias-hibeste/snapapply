import { z } from "zod";
import { env } from "@/lib/env";
import { recordProofView } from "@/lib/share/proof";
import { TOKEN, isBot, visitorId } from "@/lib/share/tokens";

const body = z.object({ seconds: z.number().int().min(0).max(86_400) });

/** A view or time-on-page ping from a proof page. Always 204, so it tells a caller nothing. */
export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const done = new Response(null, { status: 204 });
  const userAgent = request.headers.get("user-agent") ?? "";
  if (!TOKEN.test(token) || isBot(userAgent)) return done;
  // Beacons come from the page itself; anything sent from another site is ignored.
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return done;

  const text = await request.text();
  if (text.length > 200) return done;
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return done;
  }
  const parsed = body.safeParse(json);
  if (!parsed.success) return done;

  // The host sets the first x-forwarded-for entry; only its hash is kept.
  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    request.headers.get("x-real-ip") ??
    "unknown";
  await recordProofView(token, visitorId(env.shareSecret(), ip, userAgent), parsed.data.seconds);
  return done;
}
