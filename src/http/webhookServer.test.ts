import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AddressInfo } from "node:net";
import type { Update } from "grammy/types";
import { pino } from "pino";
import {
  createWebhookServer,
  secretMatches,
  WEBHOOK_PATH,
  type WebhookServer,
} from "./webhookServer.js";

const SECRET = "s".repeat(40);

describe("secretMatches", () => {
  it("accepts only the exact secret", () => {
    expect(secretMatches(SECRET, SECRET)).toBe(true);
    expect(secretMatches(SECRET, `${SECRET}x`)).toBe(false);
    expect(secretMatches(SECRET, "short")).toBe(false);
    expect(secretMatches(SECRET, undefined)).toBe(false);
    expect(secretMatches(SECRET, [SECRET])).toBe(false);
  });
});

describe("createWebhookServer", () => {
  let app: WebhookServer;
  let baseUrl: string;
  let received: Update[];

  beforeEach(async () => {
    received = [];
    app = createWebhookServer({
      secret: SECRET,
      onUpdate: vi.fn((update: Update) => {
        received.push(update);
        return Promise.resolve();
      }),
      logger: pino({ level: "silent" }),
    });
    await new Promise<void>((resolve) => app.server.listen(0, "127.0.0.1", resolve));
    const { port } = app.server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${port}`;
  });

  afterEach(async () => {
    await new Promise<void>((resolve) =>
      app.server.close(() => {
        resolve();
      }),
    );
  });

  const post = (body: string, secret?: string) =>
    fetch(`${baseUrl}${WEBHOOK_PATH}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(secret ? { "x-telegram-bot-api-secret-token": secret } : {}),
      },
      body,
    });

  it("serves a health check", async () => {
    const res = await fetch(`${baseUrl}/healthz`);
    expect(res.status).toBe(200);
  });

  it("answers the HEAD requests uptime monitors send", async () => {
    expect((await fetch(`${baseUrl}/healthz`, { method: "HEAD" })).status).toBe(200);
    expect((await fetch(`${baseUrl}/`, { method: "HEAD" })).status).toBe(200);
  });

  it("rejects a missing or wrong secret without handling the update", async () => {
    expect((await post('{"update_id":1}')).status).toBe(401);
    expect((await post('{"update_id":1}', "wrong")).status).toBe(401);
    expect(received).toHaveLength(0);
  });

  it("acknowledges and hands over a valid update", async () => {
    const res = await post('{"update_id":42}', SECRET);
    expect(res.status).toBe(200);
    await app.drain();
    expect(received).toEqual([{ update_id: 42 }]);
  });

  it("rejects bodies that are not Telegram updates", async () => {
    expect((await post("not json", SECRET)).status).toBe(400);
    expect((await post('{"hello":1}', SECRET)).status).toBe(400);
    expect(received).toHaveLength(0);
  });

  it("rejects oversized bodies", async () => {
    const big = JSON.stringify({ update_id: 1, pad: "x".repeat(1024 * 1024) });
    expect((await post(big, SECRET)).status).toBe(413);
  });

  it("returns 404 and 405 for other routes and methods", async () => {
    expect((await fetch(`${baseUrl}/nope`)).status).toBe(404);
    expect((await fetch(`${baseUrl}${WEBHOOK_PATH}`)).status).toBe(405);
  });

  it("still answers 200 when the handler fails", async () => {
    const failing = createWebhookServer({
      secret: SECRET,
      onUpdate: () => Promise.reject(new Error("handler broke")),
      logger: pino({ level: "silent" }),
    });
    await new Promise<void>((resolve) => failing.server.listen(0, "127.0.0.1", resolve));
    const { port } = failing.server.address() as AddressInfo;
    const res = await fetch(`http://127.0.0.1:${port}${WEBHOOK_PATH}`, {
      method: "POST",
      headers: { "x-telegram-bot-api-secret-token": SECRET },
      body: '{"update_id":5}',
    });
    expect(res.status).toBe(200);
    await failing.drain();
    await new Promise<void>((resolve) =>
      failing.server.close(() => {
        resolve();
      }),
    );
  });
});
