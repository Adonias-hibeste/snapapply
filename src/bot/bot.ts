import { Bot, type Context } from "grammy";
import type { BotFullInfo } from "grammy/types";
import type { Logger } from "pino";
import type { ImageInput } from "../ai/provider.js";
import type { Intake, Reply } from "./intake.js";
import { allowlist } from "./middleware/allowlist.js";
import { dedupe, type UpdateStore } from "./middleware/dedupe.js";

export interface BotDeps {
  token: string;
  ownerId: number;
  updates: UpdateStore;
  intake: Intake;
  logger: Logger;
  botInfo?: BotFullInfo;
}

const HELP = [
  "Send me a job post and I'll tell you what it asks for.",
  "",
  '• Screenshots: one or several at once. Add a caption such as "email" to choose the channel.',
  "• For small text, send the screenshot as a file so Telegram doesn't shrink it.",
  "• Or paste the post's full text.",
  "",
  "/start - check the bot is alive",
  "/help - this message",
].join("\n");

const IMAGE_TYPES: readonly string[] = ["image/jpeg", "image/png", "image/webp"];

const replier =
  (ctx: Context): Reply =>
  (text, options) =>
    ctx.reply(text, {
      ...(options?.html ? { parse_mode: "HTML" as const } : {}),
      link_preview_options: { is_disabled: true },
    });

export function createBot({ token, ownerId, updates, intake, logger, botInfo }: BotDeps): Bot {
  const bot = new Bot(token, botInfo ? { botInfo } : {});

  bot.use(allowlist(ownerId));
  bot.use(dedupe(updates));

  bot.command("start", (ctx) => ctx.reply("Hi Adonias. Send me a job post."));
  bot.command("help", (ctx) => ctx.reply(HELP));

  bot.on("message:photo", (ctx) => {
    const largest = ctx.message.photo.at(-1);
    if (!largest) return;
    intake.addImage(ctx.message.media_group_id ?? `single-${ctx.message.message_id}`, {
      fileId: largest.file_id,
      mediaType: "image/jpeg",
      caption: ctx.message.caption,
      reply: replier(ctx),
    });
  });

  bot.on("message:document", async (ctx) => {
    const { file_id: fileId, mime_type: mime } = ctx.message.document;
    if (!mime || !IMAGE_TYPES.includes(mime)) {
      await ctx.reply("I can read screenshots (JPG, PNG, WebP) or pasted text.");
      return;
    }
    intake.addImage(ctx.message.media_group_id ?? `single-${ctx.message.message_id}`, {
      fileId,
      mediaType: mime as ImageInput["mediaType"],
      caption: ctx.message.caption,
      reply: replier(ctx),
    });
  });

  bot.on("message:text", (ctx) => {
    intake.addText({ text: ctx.message.text, reply: replier(ctx) });
  });

  bot.catch((err) => {
    logger.error({ err: err.error, updateId: err.ctx.update.update_id }, "update handling failed");
  });

  return bot;
}
