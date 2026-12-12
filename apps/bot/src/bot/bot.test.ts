import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { BotFullInfo, Update } from "grammy/types";
import { pino } from "pino";
import { AiError, type AiProvider } from "@applyvue/ai/provider";
import type { JobExtraction } from "@applyvue/core/pipeline/schema";
import { testJob } from "@applyvue/core/pipeline/testJob";
import { createBot } from "./bot.js";
import { Drafting } from "./drafting.js";
import { Tracking } from "./tracking.js";
import { MemoryRepository } from "@applyvue/db/memoryRepository";
import { Intake } from "./intake.js";
import { MemoryUpdateStore } from "./middleware/dedupe.js";
import { ProfileCommands } from "./profileCommands.js";
import { ProfileStore } from "@applyvue/core/profile/store";
import { FileDocs } from "@applyvue/db/fileDocs";

const OWNER = 111;
const STRANGER = 222;
const POST = `We are hiring a Backend Engineer at Kifiya Ledger Labs. Email talent@kifiyaledger.example. ${"Details. ".repeat(30)}`;

const botInfo: BotFullInfo = {
  id: 999,
  is_bot: true,
  first_name: "Applyvue",
  username: "applyvue_test_bot",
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

function answerFor(schemaName: string, job: JobExtraction): unknown {
  if (schemaName === "review") {
    return { unsupported: [], language_errors: [], instruction_missed: [] };
  }
  if (schemaName === "draft") {
    return {
      plan: { proof_ids: [], must_include: [], tone: "plain" },
      subject: "Backend role",
      body: "Hello, I have built RAG systems.",
      form_answers: [],
      claims: [],
      gaps: ["No Rust experience"],
      fit_score: 72,
      fit_reasons: ["+ RAG systems", "- No Rust"],
    };
  }
  return job;
}

function setup(
  job: JobExtraction | Error = testJob(),
  profileDir = "profile.example",
  quota: { read?: boolean; draft?: boolean } = {},
) {
  const sent: string[] = [];
  const generate = vi.fn((request: { schemaName: string; text: string }) =>
    job instanceof Error
      ? Promise.reject(job)
      : Promise.resolve({
          data: answerFor(request.schemaName, job),
          model: "test/model",
          usage: { inputTokens: 1, outputTokens: 1, costUsd: 0 },
          latencyMs: 1,
        }),
  );
  const download = vi.fn((fileId: string) => Promise.resolve(Buffer.from(fileId)));
  const logger = pino({ level: "silent" });
  const keyboards: string[][] = [];
  const repo = new MemoryRepository();
  // Plan limits (M6): the v1 repository counts; here a test can say a limit is used up.
  if (quota.draft === false) Object.assign(repo, { useQuota: () => Promise.resolve(false) });
  const ai = { generateStructured: generate } as unknown as AiProvider;
  const drafting = new Drafting({
    ai: { provider: ai, draftModel: "d", checkModel: "c" },
    extractModel: "test/model",
    store: new ProfileStore(new FileDocs(profileDir)),
    repo,
    logger,
  });
  const intake = new Intake({
    next: drafting,
    provider: { generateStructured: generate } as unknown as AiProvider,
    model: "test/model",
    download,
    logger,
    delayMs: 10_000,
    ...(quota.read === false ? { quota: () => Promise.resolve(false) } : {}),
  });
  const profiles = new ProfileCommands({
    store: new ProfileStore(new FileDocs(profileDir)),
    provider: { generateStructured: generate } as unknown as AiProvider,
    model: "test/model",
    logger,
  });
  const bot = createBot({
    token: "123456:TEST-token-that-is-long-enough-xyz",
    ownerId: OWNER,
    updates: new MemoryUpdateStore(),
    intake,
    drafting,
    tracking: new Tracking(repo),
    profiles,
    logger,
    botInfo,
  });
  bot.api.config.use((_prev, method, payload) => {
    if (method === "sendMessage") {
      const message = payload as {
        text: string;
        reply_markup?: { inline_keyboard: { text: string; callback_data?: string }[][] };
      };
      sent.push(message.text);
      const buttons = message.reply_markup?.inline_keyboard.flat();
      if (buttons) keyboards.push(buttons.map((x) => x.callback_data ?? x.text));
      return Promise.resolve({ ok: true, result: { message_id: sent.length } } as never);
    }
    if (method === "editMessageText") {
      // An edit shows up as the newest text, the way the chat looks to the owner.
      const message = payload as {
        text: string;
        reply_markup?: { inline_keyboard: { text: string; callback_data?: string }[][] };
      };
      sent.push(message.text);
      const buttons = message.reply_markup?.inline_keyboard.flat();
      if (buttons) keyboards.push(buttons.map((x) => x.callback_data ?? x.text));
      return Promise.resolve({ ok: true, result: true } as never);
    }
    return Promise.resolve({ ok: true, result: true } as never);
  });
  return { bot, intake, sent, generate, download, keyboards, repo };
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

const extractions = (mock: { mock: { calls: [{ schemaName: string }][] } }) =>
  mock.mock.calls.filter(([request]) => request.schemaName === "job_extraction").length;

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
    expect(extractions(generate)).toBe(1);
    expect(download.mock.calls.map((c) => c[0])).toEqual(["one", "two"]);
    // One status message, edited in place, then the outcome.
    expect(sent).toEqual([
      "Reading the job post…",
      "Matching your experience…",
      expect.stringContaining("no confirmed facts"),
    ]);
  });

  it("joins a paste that Telegram split into two messages", async () => {
    const { bot, intake, generate } = setup();
    await bot.handleUpdate(update(OWNER, { text: POST }));
    await bot.handleUpdate(update(OWNER, { text: POST }));
    await intake.idle();
    expect(extractions(generate)).toBe(1);
  });

  it("asks for a missing email, then uses the answer", async () => {
    const { bot, intake, sent, repo } = setup(
      testJob({ contact_email: { value: null, confidence: 0 } }),
    );
    // A post that says to email but gives no address (one that does is copied from the text).
    await bot.handleUpdate(
      update(OWNER, {
        text: POST.replace("Email talent@kifiyaledger.example.", "Apply by email."),
      }),
    );
    await intake.idle();
    expect(sent.at(-1)).toContain("I see no address");

    await bot.handleUpdate(update(OWNER, { text: "nope" }));
    await bot.handleUpdate(update(OWNER, { text: "hr@acme.example" }));
    await intake.idle();
    expect(sent.join("\n")).toContain("doesn't look like an email");
    expect(sent.at(-1)).toContain("no confirmed facts");
    const [job] = await repo.recentJobs(1);
    expect(job?.job.contact_email.value).toBe("hr@acme.example");
  });

  it("explains what to send when the text is neither a post nor a request", async () => {
    const { bot, intake, sent } = setup(testJob({ input_kind: "other" }));
    await bot.handleUpdate(update(OWNER, { text: "hello" }));
    await intake.idle();
    expect(sent.at(-1)).toContain("find a job post or a request");
  });

  it("stops before reading when this month's job reads are used up", async () => {
    const { bot, intake, sent, generate } = setup(testJob(), "profile.example", { read: false });
    await bot.handleUpdate(update(OWNER, { text: POST }));
    await intake.idle();
    expect(sent.at(-1)).toContain("You've used this month's job reads");
    expect(generate).not.toHaveBeenCalled();
  });

  it("reads but does not draft when this month's drafts are used up", async () => {
    const dir = await mkdtemp(join(tmpdir(), "snap-quota-"));
    await writeFile(join(dir, "me.md"), "## Skills\n- RAG\n");
    await writeFile(join(dir, "style.md"), "## Samples\n\n## Style guide\n");
    const { bot, intake, sent, generate } = setup(testJob(), dir, { draft: false });
    await bot.handleUpdate(update(OWNER, { text: POST }));
    await intake.idle();
    expect(sent.at(-1)).toContain("You've used this month's drafts");
    expect(extractions(generate)).toBe(1);
    expect(generate.mock.calls.every(([request]) => request.schemaName === "job_extraction")).toBe(
      true,
    );
  });

  it("tells the owner when the model call fails", async () => {
    const { bot, intake, sent } = setup(new AiError("network", "down", true));
    await bot.handleUpdate(update(OWNER, { text: POST }));
    await intake.idle();
    expect(sent.at(-1)).toContain("tap Retry");
    expect(sent.at(-1)).toContain("(network: down)");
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

describe("drafting", () => {
  async function confirmedProfile() {
    const dir = await mkdtemp(join(tmpdir(), "snap-draft-"));
    await writeFile(join(dir, "me.md"), "## Skills\n- RAG\n");
    await writeFile(join(dir, "style.md"), "## Samples\n\n## Style guide\n");
    return dir;
  }

  describe("general requests", () => {
    const REQUEST = "I want to message Nebiyat Teklu to ask if he has any opportunity for me";
    const person = () =>
      testJob({
        input_kind: "general",
        role: { value: "Founder", confidence: 0.9 },
        company: { value: "Blih Ops", confidence: 0.9 },
        contact_name: { value: "Nebiyat Teklu", confidence: 0.95 },
        context: "LinkedIn profile of Nebiyat Teklu, Founder at Blih Ops.",
        channel: "linkedin_message",
      });

    it("drafts a message from the request and what the content shows", async () => {
      const dir = await confirmedProfile();
      const { bot, intake, sent, generate } = setup(person(), dir);
      await bot.handleUpdate(update(OWNER, { text: REQUEST }));
      await intake.idle();
      expect(sent.join("\n")).toContain("<b>Message for Nebiyat Teklu</b>");
      const call = generate.mock.calls.find(([r]) => r.schemaName === "draft")?.[0];
      expect(call?.text).toContain("Nebiyat Teklu");
      expect(call?.text).toContain(REQUEST);
      expect(sent.at(-1)).toContain("Gaps, only for you");
    });

    it("does not treat a new request as a change to the last draft", async () => {
      const dir = await confirmedProfile();
      const { bot, intake, generate } = setup(person(), dir);
      await bot.handleUpdate(update(OWNER, { text: REQUEST }));
      await intake.idle();
      await bot.handleUpdate(update(OWNER, { text: "I want to message another person too" }));
      await intake.idle();
      expect(extractions(generate)).toBe(2);
    });

    it("still treats a short change request as an edit", async () => {
      const dir = await confirmedProfile();
      const { bot, intake, generate } = setup(person(), dir);
      await bot.handleUpdate(update(OWNER, { text: REQUEST }));
      await intake.idle();
      await bot.handleUpdate(update(OWNER, { text: "make it warmer" }));
      await intake.idle();
      expect(extractions(generate)).toBe(1);
    });
  });

  async function drafted(job = testJob({ channel: "chat" })) {
    const dir = await confirmedProfile();
    const ctx = setup(job, dir);
    await ctx.bot.handleUpdate(update(OWNER, { text: POST }));
    await ctx.intake.idle();
    return { ...ctx, dir };
  }

  const press = (data: string, fromId = OWNER): Update => ({
    update_id: ++nextId,
    callback_query: {
      id: String(nextId),
      chat_instance: "1",
      from: { id: fromId, is_bot: false, first_name: "Test" },
      data,
      message: {
        message_id: 1,
        date: 1,
        chat: { id: fromId, type: "private", first_name: "Test" },
      },
    },
  });

  it("offers Retry after a failure and runs the same input again", async () => {
    const { bot, intake, sent, keyboards, generate } = setup(new AiError("network", "down", true));
    await bot.handleUpdate(update(OWNER, { text: POST }));
    await intake.idle();
    expect(keyboards.at(-1)).toContain("r|last");
    await bot.handleUpdate(press("r|last"));
    await intake.idle();
    expect(extractions(generate)).toBe(2);
    expect(sent.at(-1)).toContain("tap Retry");
  });

  it("refuses to draft without confirmed facts", async () => {
    const { bot, intake, sent } = setup();
    await bot.handleUpdate(update(OWNER, { text: POST }));
    await intake.idle();
    expect(sent.at(-1)).toContain("no confirmed facts");
  });

  it("drafts after the card, with buttons and private gaps", async () => {
    const { sent, keyboards } = await drafted();
    expect(sent.at(-2)).toContain("<pre>Hello, I have built RAG systems.</pre>");
    expect(sent.at(-2)).not.toContain("No Rust experience");
    expect(sent.at(-1)).toContain("No Rust experience");
    expect(keyboards.at(-1)?.some((b) => b.endsWith("|shorter"))).toBe(true);
    expect(keyboards.at(-1)).toContain("Copy");
  });

  it("refines from a button and from chat", async () => {
    const { bot, intake, generate, keyboards } = await drafted();
    const shorter = keyboards.at(-1)?.find((b) => b.endsWith("|shorter")) ?? "";
    await bot.handleUpdate(press(shorter));
    await bot.handleUpdate(update(OWNER, { text: "mention my mobile apps" }));
    await intake.idle();
    const prompts = generate.mock.calls
      .filter(([r]) => r.schemaName === "draft")
      .map(([r]) => r.text);
    expect(prompts).toHaveLength(3);
    expect(prompts[1]).toContain("noticeably shorter");
    expect(prompts[2]).toContain("mention my mobile apps");
  });

  it("revises the draft that a reply points at, not the newest one", async () => {
    const { bot, intake, repo, sent } = await drafted();
    // The message the bot linked to the first job (drafts may be edits of an earlier message).
    let firstDraftMessage = 0;
    for (let id = 1; id <= sent.length && !firstDraftMessage; id++) {
      if (await repo.jobIdByMessage(id)) firstDraftMessage = id;
    }
    const first = await repo.jobIdByMessage(firstDraftMessage);
    expect(first).toBeDefined();

    await bot.handleUpdate(update(OWNER, { text: `${POST} Second post.` }));
    await intake.idle();
    const [newest] = await repo.recentJobs(1);
    expect(newest?.id).not.toBe(first);

    await bot.handleUpdate(
      update(OWNER, {
        text: "make it warmer",
        reply_to_message: {
          message_id: firstDraftMessage,
          date: 1,
          chat: { id: OWNER, type: "private", first_name: "Test" },
        },
      }),
    );
    await intake.idle();
    expect((await repo.getJob(first ?? ""))?.drafts.map((d) => d.instruction)).toEqual([
      undefined,
      "make it warmer",
    ]);
    expect((await repo.getJob(newest?.id ?? ""))?.drafts).toHaveLength(1);
  });

  it("ignores button presses from strangers", async () => {
    const { bot, intake, generate, keyboards } = await drafted();
    const before = generate.mock.calls.length;
    await bot.handleUpdate(press(keyboards.at(-1)?.[0] ?? "", STRANGER));
    await intake.idle();
    expect(generate.mock.calls.length).toBe(before);
  });

  it("says so when a button is from before a restart", async () => {
    const { bot, intake, sent } = setup();
    await bot.handleUpdate(press("d|old-1|0|shorter"));
    await intake.idle();
    expect(sent.at(-1)).toContain("expired");
  });

  it("marks a draft as sent and shows it in the log and follow-ups", async () => {
    const { bot, intake, sent, keyboards, repo } = await drafted();
    const mark = keyboards.at(-1)?.find((b) => b.endsWith("|sent")) ?? "";
    await bot.handleUpdate(press(mark));
    await intake.idle();
    expect(sent.at(-1)).toContain("in 5 days");
    const [job] = await repo.recentJobs(1);
    expect(job?.status).toBe("sent");
    expect(job?.followupDueAt).toBeInstanceOf(Date);

    await bot.handleUpdate(update(OWNER, { text: "/log" }));
    expect(sent.at(-1)).toContain("<b>Sent</b>");
    await bot.handleUpdate(update(OWNER, { text: "/followups" }));
    expect(sent.at(-1)).toContain("Kifiya Ledger Labs");
    await bot.handleUpdate(update(OWNER, { text: "/stats" }));
    expect(sent.at(-1)).toContain("Sent: 1");
  });

  it("drafts a follow-up from the reminder button", async () => {
    const { bot, intake, generate, repo } = await drafted();
    const [job] = await repo.recentJobs(1);
    await bot.handleUpdate(press(`f|${job?.id ?? ""}`));
    await intake.idle();
    expect(generate.mock.calls.at(-2)?.[0].text).toContain("Follow-up message");
    expect((await repo.recentJobs(1))[0]?.drafts.at(-1)?.kind).toBe("followup");
  });

  it("saves /final as a sample for the draft's channel", async () => {
    const { bot, sent, dir } = await drafted();
    await bot.handleUpdate(update(OWNER, { text: "/final hey, i can start this week" }));
    expect(sent.at(-1)).toBe("Saved as chat. You now have 1 sample(s).");
    expect(await readFile(join(dir, "style.md"), "utf8")).toContain("i can start this week");
  });
});
