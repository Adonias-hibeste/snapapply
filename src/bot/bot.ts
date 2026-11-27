import { Bot, type Context } from "grammy";
import type { BotFullInfo } from "grammy/types";
import type { Logger } from "pino";
import { allowlist } from "./middleware/allowlist.js";
import { dedupe, type UpdateStore } from "./middleware/dedupe.js";

export interface BotDeps {
  token: string;
  ownerId: number;
  updates: UpdateStore;
  logger: Logger;
  botInfo?: BotFullInfo;
}

const HELP = [
  "SnapApply is running.",
  "",
  "/start - check the bot is alive",
  "/help - this message",
  "",
  "Any other text is echoed back for now.",
].join("\n");

export function createBot({ token, ownerId, updates, logger, botInfo }: BotDeps): Bot {
  const bot = new Bot<Context>(token, botInfo ? { botInfo } : {});

  bot.use(allowlist(ownerId));
  bot.use(dedupe(updates));

  bot.command("start", (ctx) =>
    ctx.reply("Hi Adonias. Send me a job post when the drafting is live."),
  );
  bot.command("help", (ctx) => ctx.reply(HELP));
  bot.on("message:text", (ctx) => ctx.reply(`echo: ${ctx.message.text}`));

  bot.catch((err) => {
    logger.error({ err: err.error, updateId: err.ctx.update.update_id }, "update handling failed");
  });

  return bot;
}
