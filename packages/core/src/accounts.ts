import { createHash } from "node:crypto";

// Telegram deep-link tokens: the web app puts `link_<token>` in a t.me/<bot>?start= link and
// stores only the SHA-256 of the token. 16 random bytes, base64url, is 22 characters.
const LINK_PAYLOAD = /^link_([A-Za-z0-9_-]{22})$/;

export function parseLinkPayload(payload: string): string | null {
  return LINK_PAYLOAD.exec(payload.trim())?.[1] ?? null;
}

export function linkTokenHash(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export interface AccountLinks {
  // Uses the token once. Returns the workspace it linked, or null if it was invalid or expired.
  redeem(token: string, chatId: number, telegramUserId: number): Promise<string | null>;
  isLinked(chatId: number): Promise<boolean>;
  // Saves a project description from a linked chat as a library source. False if not linked.
  addProjectNote(chatId: number, text: string): Promise<boolean>;
}

export const PROJECT_NOTE_MIN = 20;
export const PROJECT_NOTE_MAX = 20_000;

/**
 * The description in "/project …" or "new project: …", or "" for a bare "/project".
 * null when the message is not a project note at all.
 */
export function parseProjectNote(text: string): string | null {
  const match =
    /^\/project(?:@\w+)?(?:\s+([\s\S]*))?$/i.exec(text.trim()) ??
    /^new project\s*[:\-–—]\s*([\s\S]*)$/i.exec(text.trim());
  if (!match) return null;
  return (match[1] ?? "").trim();
}
