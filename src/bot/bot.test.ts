import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { BotFullInfo, Update } from "grammy/types";
import { pino } from "pino";
import { AiError, type AiProvider } from "../ai/provider.js";
import type { JobExtraction } from "../pipeline/schema.js";
import { testJob } from "../pipeline/testJob.js";
import { createBot } from "./bot.js";
import { Intake } from "./intake.js";
import { MemoryUpdateStore } from "./middleware/dedupe.js";
import { ProfileCommands } from "./profileCommands.js";
import { ProfileStore } from "../profile/store.js";

const OWNER = 111;
const STRANGER = 222;
const POST = `We are hiring a Backend Engineer at Kifiya Ledger Labs. ${"Details. ".repeat(30)}`;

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

function setup(job: JobExtraction | Error = testJob(), profileDir = "profile.example") {
  const sent: string[] = [];
  const generate = vi.fn(() =>
    job instanceof Error
      ? Promise.reject(job)
      : Promise.resolve({
          data: job,
          model: "test/model",
          usage: { inputTokens: 1, outputTokens: 1, costUsd: 0 },
          latencyMs: 1,
        }),
  );
  const download = vi.fn((fileId: string) => Promise.resolve(Buffer.from(fileId)));
  const logger = pino({ level: "silent" });
  const intake = new Intake({
    provider: { generateStructured: generate } as unknown as AiProvider,
    model: "test/model",
    download,
    logger,
    delayMs: 10_000,
  });
  const profiles = new ProfileCommands({
    store: new ProfileStore(profileDir),
    provider: { generateStructured: generate } as unknown as AiProvider,
    model: "test/model",
    logger,
  });
  const bot = createBot({
    token: "123456:TEST-token-that-is-long-enough-xyz",
    ownerId: OWNER,
    updates: new MemoryUpdateStore(),
    intake,
    profiles,
    logger,
    botInfo,
  });
  bot.api.config.use((_prev, method, payload) => {
    if (method === "sendMessage") sent.push((payload as { text: string }).text);
    return Promise.resolve({ ok: true, result: true } as never);
  });
  return { bot, intake, sent, generate, download };
}

let nextId = 0;

function update(
  fromId: number,
  content: Record<string, unknown>,
  chatType: "private" | "group" = "private",
): Update {
  const id = ++nextId;
  const text = typeof content.text === "string" ? content.text : "";
  const command = text.startsWith("/")
    ? { entities: [{ type: "bot_command", offset: 0, length: text.split(/\s/)[0]?.length }] }
    : {};
  return {
    update_id: id,
    message: {
      message_id: id,
      date: 1_764_000_000,
      from: { id: fromId, is_bot: false, first_name: "Test" },
      chat:
        chatType === "private"
          ? { id: fromId, type: "private", first_name: "Test" }
          : { id: -100, type: "group", title: "Group" },
      ...content,
      ...command,
    },
  } as Update;
}

const photo = (fileId: string, extra: Record<string, unknown> = {}) => ({
  photo: [
    { file_id: `${fileId}-small`, file_unique_id: "s", width: 90, height: 90 },
    { file_id: fileId, file_unique_id: "l", width: 900, height: 900 },
  ],
  ...extra,
});

describe("bot access", () => {
  it("ignores strangers and group chats completely", async () => {
    const { bot, intake, sent, generate, download } = setup();
    await bot.handleUpdate(update(STRANGER, { text: "/start" }));
    await bot.handleUpdate(update(STRANGER, { text: POST }));
    await bot.handleUpdate(update(STRANGER, photo("x")));
    await bot.handleUpdate(update(OWNER, { text: POST }, "group"));
    await intake.idle();
    expect(sent).toEqual([]);
    expect(generate).not.toHaveBeenCalled();
    expect(download).not.toHaveBeenCalled();
  });

  it("handles a retried update only once", async () => {
    const { bot, sent } = setup();
    const start = update(OWNER, { text: "/start" });
    await bot.handleUpdate(start);
    await bot.handleUpdate(start);
    expect(sent).toHaveLength(1);
  });
});

describe("job intake", () => {
  it("reads an album as one job using the largest photos", async () => {
    const { bot, intake, sent, generate, download } = setup();
    await bot.handleUpdate(update(OWNER, photo("one", { media_group_id: "g", caption: "email" })));
    await bot.handleUpdate(update(OWNER, photo("two", { media_group_id: "g" })));
    await intake.idle();
    expect(generate).toHaveBeenCalledTimes(1);
    expect(download.mock.calls.map((c) => c[0])).toEqual(["one", "two"]);
    expect(sent.at(-1)).toContain("<b>Understood</b>");
  });

  it("joins a paste that Telegram split into two messages", async () => {
    const { bot, intake, generate } = setup();
    await bot.handleUpdate(update(OWNER, { text: POST }));
    await bot.handleUpdate(update(OWNER, { text: POST }));
    await intake.idle();
    expect(generate).toHaveBeenCalledTimes(1);
  });

  it("asks for a missing email, then shows the updated card", async () => {
    const { bot, intake, sent } = setup(testJob({ contact_email: { value: null, confidence: 0 } }));
    await bot.handleUpdate(update(OWNER, { text: POST }));
    await intake.idle();
    expect(sent.at(-1)).toContain("I see no address");

    await bot.handleUpdate(update(OWNER, { text: "nope" }));
    await bot.handleUpdate(update(OWNER, { text: "hr@acme.example" }));
    await intake.idle();
    expect(sent.at(-2)).toContain("doesn't look like an email");
    expect(sent.at(-1)).toContain("<code>hr@acme.example</code>");
  });

  it("explains what to send when short text has no context", async () => {
    const { bot, intake, sent, generate } = setup();
    await bot.handleUpdate(update(OWNER, { text: "hello" }));
    await intake.idle();
    expect(sent).toEqual(["Send a screenshot of the job post, or paste its full text."]);
    expect(generate).not.toHaveBeenCalled();
  });

  it("tells the owner when the model call fails", async () => {
    const { bot, intake, sent } = setup(new AiError("network", "down", true));
    await bot.handleUpdate(update(OWNER, { text: POST }));
    await intake.idle();
    expect(sent.at(-1)).toContain("Send it again");
  });

  it("rejects files that are not images", async () => {
    const { bot, sent, download } = setup();
    await bot.handleUpdate(
      update(OWNER, {
        document: { file_id: "d", file_unique_id: "d", mime_type: "application/pdf" },
      }),
    );
    expect(sent.at(-1)).toContain("screenshots");
    expect(download).not.toHaveBeenCalled();
  });
});

describe("profile commands", () => {
  async function tempProfile() {
    const dir = await mkdtemp(join(tmpdir(), "snap-profile-"));
    await writeFile(join(dir, "style.md"), "# Writing style\n\n## Samples\n\n## Style guide\n");
    return dir;
  }

  it("shows unconfirmed lines as unusable", async () => {
    const { bot, sent } = setup();
    await bot.handleUpdate(update(OWNER, { text: "/profile" }));
    expect(sent.at(-1)).toContain("Confirmed facts (0)");
    expect(sent.at(-1)).toContain("Not confirmed yet");
  });

  it("saves a sample sent after /addsample without treating it as a job", async () => {
    const dir = await tempProfile();
    const { bot, intake, sent, generate } = setup(testJob(), dir);
    await bot.handleUpdate(update(OWNER, { text: "/addsample email" }));
    await bot.handleUpdate(update(OWNER, { text: POST }));
    await intake.idle();
    expect(sent.at(-1)).toBe("Saved as email. You now have 1 sample(s).");
    expect(await readFile(join(dir, "style.md"), "utf8")).toContain("- channel: email");
    expect(generate).not.toHaveBeenCalled();
  });

  it("saves an inline sample and needs three before rebuilding", async () => {
    const dir = await tempProfile();
    const { bot, sent, generate } = setup(testJob(), dir);
    await bot.handleUpdate(update(OWNER, { text: "/addsample chat hey I saw your post" }));
    await bot.handleUpdate(update(OWNER, { text: "/style rebuild" }));
    expect(sent).toEqual([
      "Saved as chat. You now have 1 sample(s).",
      "I need at least 3 samples, I have 1.",
    ]);
    expect(generate).not.toHaveBeenCalled();
  });
});
