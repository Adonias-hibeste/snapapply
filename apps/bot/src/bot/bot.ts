import { Bot, InlineKeyboard, type Context } from "grammy";
import type { BotFullInfo } from "grammy/types";
import type { Logger } from "pino";
import type { ImageInput } from "@applyvue/ai/provider";
import type { Drafting } from "./drafting.js";
import type { Tracking } from "./tracking.js";
import type { Intake, Reply, ReplyOptions } from "./intake.js";
import { allowlist } from "./middleware/allowlist.js";
import { accountLink } from "./middleware/accountLink.js";
import type { AccountLinks } from "@applyvue/core/accounts";
import { dedupe, type UpdateStore } from "./middleware/dedupe.js";
import type { ProfileCommands } from "./profileCommands.js";
import type { SampleChannel } from "@applyvue/core/profile/style";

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
  appUrl?: string | undefined;
  accountLinks?: AccountLinks | undefined;
}

export const WELCOME = [
  "<b>Applyvue</b>",
  "I turn a job post, a profile or any request into a message in your voice. I only draft. You decide what to send.",
  "",
  "<b>How it works</b>",
  "1. Send a screenshot, paste the text, or tell me what you want to write.",
  "2. I show what I understood, a fit score for jobs and a quality report.",
  "3. Copy the message, or change it with a button or a few words.",
  "",
  "/help lists everything I can do.",
].join("\n");

export const HELP = [
  "<b>Send me</b>",
  "• A job post: one or more screenshots, or the full text.",
  '• Anything else with a request, for example a profile screenshot with the caption "short message asking about work".',
  '• A caption such as "email" or "linkedin" picks the format.',
  "• Small text reads better when the screenshot is sent as a file.",
  "",
  "<b>Change a draft</b>",
  'Use the buttons, or write what you want, for example "mention my mobile apps" or "follow up".',
  "",
  "<b>Track</b>",
  "/log  recent applications",
  "/stats  sent, reply rate, interviews",
  "/followups  waiting for an answer",
  "/reply  answer their message",
  "",
  "<b>Your voice</b>",
  "/profile  the facts I'm allowed to use",
  "/style  your writing rules, /style rebuild to relearn",
  "/addsample  save a message you wrote, e.g. /addsample email",
  "/final  save the version you actually sent",
  "",
  "<b>Settings</b>",
  "/settings  follow-up days, note limit, tone",
  "/app  open the companion app",
].join("\n");

const IMAGE_TYPES: readonly string[] = ["image/jpeg", "image/png", "image/webp"];

const sendOptions = (options?: ReplyOptions) => ({
  ...(options?.html ? { parse_mode: "HTML" as const } : {}),
  ...(options?.keyboard ? { reply_markup: options.keyboard } : {}),
  link_preview_options: { is_disabled: true },
});

function replier(ctx: Context): Reply {
  const reply: Reply = async (text, options) =>
    (await ctx.reply(text, sendOptions(options))).message_id;
  const chatId = ctx.chat?.id;
  if (chatId !== undefined) {
    reply.edit = async (messageId, text, options) => {
      try {
        await ctx.api.editMessageText(chatId, messageId, text, sendOptions(options));
      } catch (error) {
        // Telegram refuses an edit that changes nothing. That is not a failure.
        if (!/message is not modified/i.test(String(error))) throw error;
      }
    };
  }
  return reply;
}

async function sampleChannel(drafting: Drafting): Promise<SampleChannel | null> {
  const draft = await drafting.activeDraft();
  if (!draft) return null;
  return draft.kind === "application" || draft.kind === "general" ? draft.channel : draft.kind;
}

export function createBot(deps: BotDeps): Bot {
  const { token, ownerId, updates, intake, drafting, tracking, profiles, logger, botInfo, appUrl } =
    deps;
  const { accountLinks } = deps;
  const appButton = appUrl ? new InlineKeyboard().webApp("Open app", appUrl) : undefined;
  const bot = new Bot(token, botInfo ? { botInfo } : {});

  if (accountLinks) {
    // Dedupe first so a retried /start link_… is not redeemed twice.
    bot.use(dedupe(updates));
    bot.use(accountLink(accountLinks, ownerId, logger));
    bot.use(allowlist(ownerId));
  } else {
    bot.use(allowlist(ownerId));
    bot.use(dedupe(updates));
  }

  bot.command("start", (ctx) =>
    ctx.reply(WELCOME, { parse_mode: "HTML", ...(appButton ? { reply_markup: appButton } : {}) }),
  );
  bot.command("app", (ctx) =>
    appButton
      ? ctx.reply("Your applications, follow-ups and stats.", { reply_markup: appButton })
      : ctx.reply("The app is only available on the live server."),
  );
  bot.command("help", (ctx) => ctx.reply(HELP, { parse_mode: "HTML" }));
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
    } else if (type === "r") {
      intake.retry(reply);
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
