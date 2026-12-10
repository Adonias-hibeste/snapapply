import type { AccountLinks } from "@applyvue/core/accounts";
import type { Context } from "grammy";
import pino from "pino";
import { describe, expect, it, vi } from "vitest";
import {
  accountLink,
  LINK_FAILED,
  LINKED,
  LINKED_WAITING,
  NOTE_HOW,
  NOTE_NOT_LINKED,
  NOTE_SAVED,
} from "./accountLink.js";

const OWNER = 1;
const TOKEN = "AAAAAAAAAAAAAAAAAAAAAA";

function setup(result: { workspace?: string; linked?: boolean } = {}) {
  const redeem = vi.fn<AccountLinks["redeem"]>(() => Promise.resolve(result.workspace ?? null));
  const isLinked = vi.fn<AccountLinks["isLinked"]>(() => Promise.resolve(result.linked ?? false));
  const addProjectNote = vi.fn<AccountLinks["addProjectNote"]>(() =>
    Promise.resolve(result.linked ?? false),
  );
  const links: AccountLinks = { redeem, isLinked, addProjectNote };
  return {
    redeem,
    isLinked,
    addProjectNote,
    mw: accountLink(links, OWNER, pino({ level: "silent" })),
  };
}

function ctx(fromId: number, text: string, type = "private") {
  const reply = vi.fn(() => Promise.resolve());
  return {
    reply,
    value: {
      chat: { id: fromId, type },
      from: { id: fromId },
      message: { text },
      reply,
    } as unknown as Context,
  };
}

describe("accountLink", () => {
  it("links a chat with a valid token", async () => {
    const { redeem, mw } = setup({ workspace: "ws" });
    const c = ctx(42, `/start link_${TOKEN}`);
    const next = vi.fn();
    await mw(c.value, next);
    expect(redeem).toHaveBeenCalledWith(TOKEN, 42, 42);
    expect(c.reply).toHaveBeenCalledWith(LINKED);
    expect(next).not.toHaveBeenCalled();
  });

  it("says so when a token is used or expired", async () => {
    const { mw } = setup();
    const c = ctx(42, `/start link_${TOKEN}`);
    await mw(c.value, vi.fn());
    expect(c.reply).toHaveBeenCalledWith(LINK_FAILED);
  });

  it("stays silent for strangers", async () => {
    const { redeem, mw } = setup();
    for (const text of ["hello", "/start", "/start link_short"]) {
      const c = ctx(42, text);
      const next = vi.fn();
      await mw(c.value, next);
      expect(c.reply).not.toHaveBeenCalled();
      expect(next).not.toHaveBeenCalled();
    }
    expect(redeem).not.toHaveBeenCalled();
  });

  it("tells linked non-owners that drafting is coming, without running the pipeline", async () => {
    const { mw } = setup({ linked: true });
    const c = ctx(42, "a job post");
    const next = vi.fn();
    await mw(c.value, next);
    expect(c.reply).toHaveBeenCalledWith(LINKED_WAITING);
    expect(next).not.toHaveBeenCalled();
  });

  it("passes the owner through", async () => {
    const { isLinked, mw } = setup();
    const c = ctx(OWNER, "a job post");
    const next = vi.fn();
    await mw(c.value, next);
    expect(next).toHaveBeenCalled();
    expect(isLinked).not.toHaveBeenCalled();
  });

  it("ignores group chats", async () => {
    const { redeem, mw } = setup();
    const c = ctx(42, `/start link_${TOKEN}`, "group");
    await mw(c.value, vi.fn());
    expect(redeem).not.toHaveBeenCalled();
  });

  it("saves a project note from a linked chat", async () => {
    const { addProjectNote, mw } = setup({ linked: true });
    const c = ctx(42, "/project Built a booking app for a salon chain in Flutter.");
    const next = vi.fn();
    await mw(c.value, next);
    expect(addProjectNote).toHaveBeenCalledWith(
      42,
      "Built a booking app for a salon chain in Flutter.",
    );
    expect(c.reply).toHaveBeenCalledWith(NOTE_SAVED);
    expect(next).not.toHaveBeenCalled();
  });

  it("explains a bare /project", async () => {
    const { addProjectNote, mw } = setup({ linked: true });
    const c = ctx(42, "/project");
    await mw(c.value, vi.fn());
    expect(addProjectNote).not.toHaveBeenCalled();
    expect(c.reply).toHaveBeenCalledWith(NOTE_HOW);
  });

  it("tells the owner to link first, and stays silent for strangers", async () => {
    const { mw } = setup({ linked: false });
    const owner = ctx(OWNER, "new project: Built a gym app with Kotlin for a chain.");
    await mw(owner.value, vi.fn());
    expect(owner.reply).toHaveBeenCalledWith(NOTE_NOT_LINKED);
    const stranger = ctx(42, "new project: Built a gym app with Kotlin for a chain.");
    await mw(stranger.value, vi.fn());
    expect(stranger.reply).not.toHaveBeenCalled();
  });
});
