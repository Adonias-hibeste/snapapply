import { createHash, createHmac, timingSafeEqual } from "node:crypto";

// Telegram signs both the Mini App launch data and the Login Widget data with the bot token.
// https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
// https://core.telegram.org/widgets/login#checking-authorization

export const MAX_AUTH_AGE_SECONDS = 24 * 60 * 60;
export const SESSION_SECONDS = 7 * 24 * 60 * 60;
export const SESSION_COOKIE = "sa_session";

export interface TelegramUser {
  id: number;
  firstName: string;
}

const hexEqual = (a: string, b: string): boolean => {
  const left = Buffer.from(a, "hex");
  const right = Buffer.from(b, "hex");
  return left.length === right.length && left.length > 0 && timingSafeEqual(left, right);
};

const fresh = (authDate: number, now: number): boolean =>
  Number.isFinite(authDate) && now - authDate >= -60 && now - authDate <= MAX_AUTH_AGE_SECONDS;

function checkString(fields: Map<string, string>): string {
  return [...fields.entries()]
    .filter(([key]) => key !== "hash")
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");
}

export function verifyInitData(
  initData: string,
  botToken: string,
  now = Date.now() / 1000,
): TelegramUser | null {
  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  if (!hash) return null;
  // Every field but the hash is signed, including the newer "signature" field (that one is for
  // checking without the bot token; leaving it out here made every check fail).
  const fields = new Map(params.entries());
  const secret = createHmac("sha256", "WebAppData").update(botToken).digest();
  const expected = createHmac("sha256", secret).update(checkString(fields)).digest("hex");
  if (!hexEqual(expected, hash) || !fresh(Number(params.get("auth_date")), now)) return null;
  try {
    const user = JSON.parse(params.get("user") ?? "") as { id?: unknown; first_name?: unknown };
    if (typeof user.id !== "number") return null;
    return { id: user.id, firstName: typeof user.first_name === "string" ? user.first_name : "" };
  } catch {
    return null;
  }
}

export function verifyLoginWidget(
  data: Record<string, unknown>,
  botToken: string,
  now = Date.now() / 1000,
): TelegramUser | null {
  const hash = data.hash;
  if (typeof hash !== "string") return null;
  const fields = new Map(
    Object.entries(data)
      .filter(([, value]) => typeof value === "string" || typeof value === "number")
      .map(([key, value]) => [key, String(value)]),
  );
  const secret = createHash("sha256").update(botToken).digest();
  const expected = createHmac("sha256", secret).update(checkString(fields)).digest("hex");
  if (!hexEqual(expected, hash) || !fresh(Number(data.auth_date), now)) return null;
  const id = Number(data.id);
  if (!Number.isSafeInteger(id)) return null;
  return { id, firstName: typeof data.first_name === "string" ? data.first_name : "" };
}

// A session is "<user id>.<expiry>.<signature>", signed with a key derived from the bot token,
// so revoking the token also ends every session.
const sessionKey = (botToken: string): Buffer =>
  // Label kept from the old name, so existing sessions stay valid.
  createHmac("sha256", "snapapply-session").update(botToken).digest();

const sign = (payload: string, botToken: string): string =>
  createHmac("sha256", sessionKey(botToken)).update(payload).digest("hex");

export function createSession(userId: number, botToken: string, now = Date.now() / 1000): string {
  const payload = `${userId}.${Math.floor(now) + SESSION_SECONDS}`;
  return `${payload}.${sign(payload, botToken)}`;
}

export function readSession(
  token: string | undefined,
  botToken: string,
  now = Date.now() / 1000,
): number | null {
  const [id, expiry, signature] = token?.split(".") ?? [];
  if (!id || !expiry || !signature) return null;
  if (!hexEqual(sign(`${id}.${expiry}`, botToken), signature)) return null;
  if (Number(expiry) < now) return null;
  const userId = Number(id);
  return Number.isSafeInteger(userId) ? userId : null;
}
