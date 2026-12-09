import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { timingSafeEqual } from "node:crypto";
import type { Update } from "grammy/types";
import type { Logger } from "pino";
import { isWebPath, type WebHandler } from "./web.js";

export const WEBHOOK_PATH = "/telegram/webhook";
const SECRET_HEADER = "x-telegram-bot-api-secret-token";
const MAX_BODY_BYTES = 1024 * 1024;

export interface WebhookServerDeps {
  secret: string;
  onUpdate: (update: Update) => Promise<void>;
  logger: Logger;
  // The companion app and its API, served by the same process.
  web?: WebHandler;
}

export interface WebhookServer {
  server: Server;
  drain: () => Promise<void>;
}

export function secretMatches(expected: string, received: string | string[] | undefined): boolean {
  if (typeof received !== "string") return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(received);
  return a.length === b.length && timingSafeEqual(a, b);
}

function send(res: ServerResponse, status: number, body = ""): void {
  res.writeHead(status, { "content-type": "text/plain; charset=utf-8" });
  res.end(body);
}

async function readBody(req: IncomingMessage): Promise<string | null> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

function isUpdate(value: unknown): value is Update {
  return (
    typeof value === "object" &&
    value !== null &&
    "update_id" in value &&
    Number.isInteger(value.update_id)
  );
}

export function createWebhookServer({
  secret,
  onUpdate,
  logger,
  web,
}: WebhookServerDeps): WebhookServer {
  const inFlight = new Set<Promise<void>>();

  const handle = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const path = new URL(req.url ?? "/", "http://localhost").pathname;

    if ((req.method === "GET" || req.method === "HEAD") && (path === "/healthz" || path === "/")) {
      send(res, 200, "ok");
      return;
    }
    if (web && isWebPath(path)) {
      web(req, res);
      return;
    }
    if (path !== WEBHOOK_PATH) {
      send(res, 404, "not found");
      return;
    }
    if (req.method !== "POST") {
      send(res, 405, "method not allowed");
      return;
    }
    if (!secretMatches(secret, req.headers[SECRET_HEADER])) {
      logger.warn("webhook request with bad secret token");
      send(res, 401, "unauthorized");
      return;
    }

    const raw = await readBody(req);
    if (raw === null) {
      send(res, 413, "payload too large");
      return;
    }

    let update: unknown;
    try {
      update = JSON.parse(raw);
    } catch {
      send(res, 400, "invalid json");
      return;
    }
    if (!isUpdate(update)) {
      send(res, 400, "not a telegram update");
      return;
    }

    send(res, 200);

    const job = onUpdate(update)
      .catch((err: unknown) => {
        logger.error({ err, updateId: update.update_id }, "webhook update failed");
      })
      .finally(() => inFlight.delete(job));
    inFlight.add(job);
  };

  const server = createServer((req, res) => {
    handle(req, res).catch((err: unknown) => {
      logger.error({ err }, "webhook request failed");
      if (!res.headersSent) send(res, 500, "internal error");
    });
  });

  return {
    server,
    drain: async () => {
      await Promise.allSettled([...inFlight]);
    },
  };
}
