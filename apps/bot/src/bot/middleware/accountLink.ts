import type { AccountLinks } from "@applyvue/core/accounts";
import {
  parseLinkPayload,
  parseProjectNote,
  PROJECT_NOTE_MAX,
  PROJECT_NOTE_MIN,
} from "@applyvue/core/accounts";
import type { MiddlewareFn } from "grammy";
import type { Logger } from "pino";

export const LINKED =
  "Connected to your Applyvue account. You can disconnect this chat any time in Settings on the web.";
export const LINK_FAILED =
  "That link has expired or was already used. Open Settings on the web and press Connect Telegram again.";
export const NOTE_SAVED =
  "Got it. Reading it now. I'll tell you what to add to your library; nothing is used until you accept it.";
export const NOTE_HOW =
  "Send /project followed by what you built, for whom, and the result. For example: /project Built a booking app for a salon chain in Flutter. Three salons use it daily.";
export const NOTE_TOO_LONG = "That's too long for one note. Send up to 20,000 characters.";
export const NOTE_NOT_LINKED =
  "Connect this chat to your Applyvue account first: open Settings on the web and press Connect Telegram.";
export const LINKED_WAITING =
  "This chat is connected to your Applyvue account. Drafting from Telegram opens soon; use the web app until then.";

// Runs before the owner allowlist. It answers only two kinds of message from non-owners:
// a /start with a well-formed link token, and anything from a chat already linked to an account.
// Everyone else still gets silence. Until the cut-over the drafting pipeline stays owner-only,
// because it still reads the owner's profile.
export function accountLink(links: AccountLinks, ownerId: number, logger: Logger): MiddlewareFn {
  return async (ctx, next) => {
    const chat = ctx.chat;
    const from = ctx.from;
    if (!chat || !from || chat.type !== "private") return next();

    const text = ctx.message?.text ?? "";
    const payload = text.startsWith("/start ") ? text.slice(7) : null;
    const token = payload ? parseLinkPayload(payload) : null;
    if (token) {
      try {
        const workspace = await links.redeem(token, chat.id, from.id);
        logger.info({ chatId: chat.id, linked: Boolean(workspace) }, "telegram link attempt");
        await ctx.reply(workspace ? LINKED : LINK_FAILED);
      } catch (err) {
        logger.error({ err, chatId: chat.id }, "telegram link failed");
        await ctx.reply(
          "Something went wrong connecting this chat. Try the link again in a minute.",
        );
      }
      return;
    }

    // "/project …" or "new project: …" adds to the proof library of the linked account,
    // the owner's included.
    const note = parseProjectNote(text);
    if (note !== null) {
      if (note.length < PROJECT_NOTE_MIN) {
        await ctx.reply(NOTE_HOW);
        return;
      }
      if (note.length > PROJECT_NOTE_MAX) {
        await ctx.reply(NOTE_TOO_LONG);
        return;
      }
      try {
        const saved = await links.addProjectNote(chat.id, note);
        logger.info({ chatId: chat.id, saved, length: note.length }, "project note");
        if (saved) await ctx.reply(NOTE_SAVED);
        else if (from.id === ownerId) await ctx.reply(NOTE_NOT_LINKED);
        // Unlinked strangers still get silence.
      } catch (err) {
        logger.error({ err, chatId: chat.id }, "project note failed");
        await ctx.reply("Couldn't save that. Try again in a minute.");
      }
      return;
    }

    if (from.id === ownerId) return next();
    try {
      if (await links.isLinked(chat.id)) await ctx.reply(LINKED_WAITING);
    } catch (err) {
      logger.error({ err, chatId: chat.id }, "telegram link lookup failed");
    }
  };
}
