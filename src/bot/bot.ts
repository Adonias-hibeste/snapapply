import { Bot, type Context } from "grammy";
import type { BotFullInfo } from "grammy/types";
import type { Logger } from "pino";
import type { ImageInput } from "../ai/provider.js";
import type { Drafting } from "./drafting.js";
import type { Tracking } from "./tracking.js";
import type { Intake, Reply } from "./intake.js";
import { allowlist } from "./middleware/allowlist.js";
import { dedupe, type UpdateStore } from "./middleware/dedupe.js";
import type { ProfileCommands } from "./profileCommands.js";
import type { SampleChannel } from "../profile/style.js";

export interface BotDeps {
  token: string;
  ownerId: number;
  updates: UpdateStore;
  intake: Intake;
  drafting: Drafting;
  tracking: Tracking;
  profiles: ProfileCommands;
  logger: Logger;
  botInfo?: BotFullInfo;
}

const HELP = [
  "Send me a job post and I'll draft the application for you to send.",
  "",
  'Then ask for changes in your own words, e.g. "mention my mobile apps" or "follow up".',
  "",
  '• Screenshots: one or several at once. Add a caption such as "email" to choose the channel.',
  "• For small text, send the screenshot as a file so Telegram doesn't shrink it.",
  "• Or paste the post's full text.",
  "",
  "/reply - draft an answer to their message",
  "/log - recent applications",
  "/stats - sent, reply rate, interviews",
  "/followups - applications waiting for an answer",
  "/settings - follow-up days, note limit, tone",
  "/final - save the version you actually sent, so I learn your style",
  "/profile - the facts I'm allowed to use",
  "/style - your writing rules (/style rebuild to relearn)",
  "/addsample - save a message you wrote, e.g. /addsample email",
  "/start - check the bot is alive",
  "/help - this message",
].join("\n");

const IMAGE_TYPES: readonly string[] = ["image/jpeg", "image/png", "image/webp"];

const replier =
  (ctx: Context): Reply =>
  async (text, options) => {
    const sent = await ctx.reply(text, {
      ...(options?.html ? { parse_mode: "HTML" as const } : {}),
      ...(options?.keyboard ? { reply_markup: options.keyboard } : {}),
      link_preview_options: { is_disabled: true },
    });
    return sent.message_id;
  };

async function sampleChannel(drafting: Drafting): Promise<SampleChannel | null> {
  const draft = await drafting.activeDraft();
  if (!draft) return null;
  return draft.kind === "application" || draft.kind === "general" ? draft.channel : draft.kind;
}

export function createBot(deps: BotDeps): Bot {
  const { token, ownerId, updates, intake, drafting, tracking, profiles, logger, botInfo } = deps;
  const bot = new Bot(token, botInfo ? { botInfo } : {});

  bot.use(allowlist(ownerId));
  bot.use(dedupe(updates));

  bot.command("start", (ctx) => ctx.reply("Hi Adonias. Send me a job post."));
  bot.command("help", (ctx) => ctx.reply(HELP));
  bot.command("profile", (ctx) => profiles.profile(replier(ctx)));
  bot.command("style", (ctx) => profiles.style(ctx.match, replier(ctx)));
  bot.command("addsample", (ctx) => profiles.addSample(ctx.match, replier(ctx)));
  bot.command("cancel", (ctx) => profiles.cancel(replier(ctx)));
  bot.command("final", async (ctx) =>
    profiles.final(ctx.match, await sampleChannel(drafting), replier(ctx)),
  );
  bot.command("log", (ctx) => tracking.log(replier(ctx)));
  bot.command("stats", (ctx) => tracking.stats(replier(ctx)));
  bot.command("followups", (ctx) => tracking.followups(replier(ctx)));
  bot.command("settings", (ctx) => tracking.settings(ctx.match, replier(ctx)));
  bot.command("reply", (ctx) => {
    const reply = replier(ctx);
    const message = ctx.match;
    intake.run(reply, () => drafting.replyCommand(message, reply));
  });

  bot.on("callback_query:data", async (ctx) => {
    await ctx.answerCallbackQuery();
    const reply = replier(ctx);
    const [type, key = "", index = "", action = ""] = ctx.callbackQuery.data.split("|");
    if (type === "d") {
      intake.run(reply, () => drafting.button(key, Number(index), action, reply));
    } else if (type === "p") {
      intake.run(reply, () => drafting.pickJob(key, reply));
    } else if (type === "s") {
      intake.run(reply, () => tracking.setStatus(key, index, reply));
    } else if (type === "j") {
      intake.run(reply, () => tracking.show(key, reply));
    } else if (type === "f") {
      intake.run(reply, () => drafting.followUp(key, reply));
    } else if (type === "z") {
      intake.run(reply, () => tracking.snooze(key, reply));
    }
  });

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

  bot.on("message:text", async (ctx) => {
    const reply = replier(ctx);
    if (await profiles.takeText(ctx.message.text, reply)) return;
    intake.addText({
      text: ctx.message.text,
      reply,
      replyTo: ctx.message.reply_to_message?.message_id,
    });
  });

  bot.catch((err) => {
    logger.error({ err: err.error, updateId: err.ctx.update.update_id }, "update handling failed");
  });

  return bot;
}
