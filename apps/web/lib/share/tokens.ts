import { createHash, createHmac, randomInt } from "node:crypto";

/** A proof link's token: 128 bits as base64url. */
export const TOKEN = /^[A-Za-z0-9_-]{22}$/;

/**
 * The token for a link id. It is derived with the server's secret instead of stored, so the
 * database (which keeps only its hash) cannot open a page, yet the owner can copy the link again.
 */
export function linkToken(
  secret: string,
  linkId: string,
  kind: "proof" | "deal" = "proof",
): string {
  return createHmac("sha256", secret)
    .update(`${kind}:${linkId}`)
    .digest()
    .subarray(0, 16)
    .toString("base64url");
}

/** The stored form of a token, as Postgres bytea text. */
export function tokenHash(token: string): string {
  return `\\x${createHash("sha256").update(token).digest("hex")}`;
}

/**
 * A visitor for view counts: a keyed hash of address and browser. Without the secret it cannot
 * be turned back into an address, and nothing is stored on the visitor's device.
 */
export function visitorId(secret: string, ip: string, userAgent: string): string {
  return createHmac("sha256", secret)
    .update(`visitor:${ip}\n${userAgent}`)
    .digest("hex")
    .slice(0, 32);
}

// Link previews and crawlers. They usually run no script, so this is only a second line.
const BOTS =
  /bot|crawler|spider|preview|facebookexternalhit|slackbot|telegrambot|whatsapp|linkedin|embedly|curl|wget|python|headless/i;
export const isBot = (userAgent: string) => !userAgent || BOTS.test(userAgent);

/** A 6-digit signing code, evenly spread. */
export const signCode = () => String(randomInt(0, 1_000_000)).padStart(6, "0");

/**
 * The stored form of a signing code: keyed with the server's secret and tied to its version and
 * email, so a leaked table can't be tried offline and a code works only where it was sent.
 */
export function signCodeHash(secret: string, sendId: string, email: string, code: string): string {
  const mac = createHmac("sha256", secret)
    .update(`sign:${sendId}:${email.trim().toLowerCase()}:${code}`)
    .digest("hex");
  return `\\x${mac}`;
}

export const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
export const CODE = /^\d{6}$/;
