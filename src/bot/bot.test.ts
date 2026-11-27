import { describe, expect, it } from "vitest";
import type { Update, BotFullInfo } from "grammy/types";
import { pino } from "pino";
import { createBot } from "./bot.js";
import { MemoryUpdateStore } from "./middleware/dedupe.js";

const OWNER = 111;
const STRANGER = 222;

const botInfo: BotFullInfo = {
  id: 999,
  is_bot: true,
  first_name: "SnapApply",
  username: "snapapply_test_bot",
  can_join_groups: false,
  can_read_all_group_messages: false,
  supports_inline_queries: false,
  can_connect_to_business: false,
  has_main_web_app: false,
  has_topics_enabled: false,
  allows_users_to_create_topics: false,
  supports_guest_queries: false,
  needs_inline_query_location: false,
  has_topic_sidebar: false,
  can_manage_bots: false,
  supports_join_request_queries: false,
};

interface ApiCall {
  method: string;
  payload: Record<string, unknown>;
}

function setup() {
  const calls: ApiCall[] = [];
  const bot = createBot({
    token: "123456:TEST-token-that-is-long-enough-xyz",
    ownerId: OWNER,
    updates: new MemoryUpdateStore(),
    logger: pino({ level: "silent" }),
    botInfo,
  });
  bot.api.config.use((_prev, method, payload) => {
    calls.push({ method, payload });
    return Promise.resolve({ ok: true, result: true } as never);
  });
  return { bot, calls };
}

function textUpdate(
  updateId: number,
  fromId: number,
  text: string,
  chatType: "private" | "group" = "private",
): Update {
  const isCommand = text.startsWith("/");
  return {
    update_id: updateId,
    message: {
      message_id: updateId,
      date: 1_764_000_000,
      text,
      from: { id: fromId, is_bot: false, first_name: "Test" },
      chat:
        chatType === "private"
          ? { id: fromId, type: "private", first_name: "Test" }
          : { id: -100, type: "group", title: "Group" },
      ...(isCommand
        ? {
            entities: [
              { type: "bot_command", offset: 0, length: (text.split(" ")[0] ?? text).length },
            ],
          }
        : {}),
    },
  };
}

describe("createBot", () => {
  it("echoes text from the owner", async () => {
    const { bot, calls } = setup();
    await bot.handleUpdate(textUpdate(1, OWNER, "hello"));
    expect(calls).toHaveLength(1);
    expect(calls[0]?.method).toBe("sendMessage");
    expect(calls[0]?.payload).toMatchObject({ chat_id: OWNER, text: "echo: hello" });
  });

  it("ignores strangers without calling the Telegram API", async () => {
    const { bot, calls } = setup();
    await bot.handleUpdate(textUpdate(2, STRANGER, "hello"));
    await bot.handleUpdate(textUpdate(3, STRANGER, "/start"));
    expect(calls).toHaveLength(0);
  });

  it("ignores the owner in group chats", async () => {
    const { bot, calls } = setup();
    await bot.handleUpdate(textUpdate(4, OWNER, "hello", "group"));
    expect(calls).toHaveLength(0);
  });

  it("handles a retried update only once", async () => {
    const { bot, calls } = setup();
    await bot.handleUpdate(textUpdate(5, OWNER, "hello"));
    await bot.handleUpdate(textUpdate(5, OWNER, "hello"));
    expect(calls).toHaveLength(1);
  });

  it("answers /start and /help", async () => {
    const { bot, calls } = setup();
    await bot.handleUpdate(textUpdate(6, OWNER, "/start"));
    await bot.handleUpdate(textUpdate(7, OWNER, "/help"));
    expect(calls.map((c) => c.payload.text)).toEqual([
      expect.stringContaining("Hi Adonias"),
      expect.stringContaining("/help"),
    ]);
  });
});
