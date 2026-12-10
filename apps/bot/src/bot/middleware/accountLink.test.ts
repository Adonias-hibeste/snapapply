import type { AccountLinks } from "@applyvue/core/accounts";
import type { Context } from "grammy";
import pino from "pino";
import { describe, expect, it, vi } from "vitest";
import { accountLink, LINK_FAILED, LINKED, LINKED_WAITING } from "./accountLink.js";

const OWNER = 1;
const TOKEN = "AAAAAAAAAAAAAAAAAAAAAA";

function setup(result: { workspace?: string; linked?: boolean } = {}) {
  const redeem = vi.fn<AccountLinks["redeem"]>(() => Promise.resolve(result.workspace ?? null));
  const isLinked = vi.fn<AccountLinks["isLinked"]>(() => Promise.resolve(result.linked ?? false));
  const links: AccountLinks = { redeem, isLinked };
  return { redeem, isLinked, mw: accountLink(links, OWNER, pino({ level: "silent" })) };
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
});
