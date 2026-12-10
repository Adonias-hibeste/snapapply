import type { AccountLinks } from "@applyvue/core/accounts";
import { parseLinkPayload } from "@applyvue/core/accounts";
import type { MiddlewareFn } from "grammy";
import type { Logger } from "pino";

export const LINKED =
  "Connected to your Applyvue account. You can disconnect this chat any time in Settings on the web.";
export const LINK_FAILED =
  "That link has expired or was already used. Open Settings on the web and press Connect Telegram again.";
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

    if (from.id === ownerId) return next();
    try {
      if (await links.isLinked(chat.id)) await ctx.reply(LINKED_WAITING);
    } catch (err) {
      logger.error({ err, chatId: chat.id }, "telegram link lookup failed");
    }
  };
}
