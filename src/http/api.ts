import { Hono, type Context } from "hono";
import { deleteCookie, setCookie } from "hono/cookie";
import type { JobRecord, Repository } from "../db/repository.js";
import {
  createSession,
  readSession,
  SESSION_COOKIE,
  SESSION_SECONDS,
  verifyInitData,
  verifyLoginWidget,
  type TelegramUser,
} from "./auth.js";

export interface ApiDeps {
  botToken: string;
  botUsername: string;
  ownerId: number;
  repo: Repository;
  production: boolean;
}

type Env = { Variables: { userId: number } };

const PRIVATE = { error: "This app is private." } as const;
const APPLICATION_LIMIT = 200;

export function applicationSummary(record: JobRecord) {
  const { job } = record;
  return {
    id: record.id,
    role: job.role.value,
    company: job.company.value,
    contact: job.contact_name.value,
    kind: job.input_kind === "general" ? "message" : "application",
    channel: record.drafts.at(-1)?.channel ?? job.channel,
    status: record.status,
    versions: record.drafts.length,
    createdAt: record.createdAt.toISOString(),
    sentAt: record.sentAt?.toISOString() ?? null,
    followupDueAt: record.followupDueAt?.toISOString() ?? null,
  };
}

const cookie = (header: string | undefined): string | undefined =>
  header
    ?.split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${SESSION_COOKIE}=`))
    ?.slice(SESSION_COOKIE.length + 1);

export function createApi(deps: ApiDeps) {
  const { botToken, ownerId, repo, production } = deps;
  const api = new Hono<Env>().basePath("/api");

  const startSession = (c: Context<Env>, userId: number) => {
    setCookie(c, SESSION_COOKIE, createSession(userId, botToken), {
      httpOnly: true,
      secure: production,
      sameSite: "Lax",
      path: "/",
      maxAge: SESSION_SECONDS,
    });
  };

  // Only the owner gets in. Telegram proves who the person is, this decides whether they may enter.
  const owner = (user: TelegramUser | null): user is TelegramUser => user?.id === ownerId;

  api.get("/config", (c) => c.json({ botUsername: deps.botUsername }));

  api.post("/auth/telegram", async (c) => {
    const body: { initData?: unknown; widget?: unknown } = await c.req
      .json<{ initData?: unknown; widget?: unknown }>()
      .catch(() => ({}));
    const user =
      typeof body.initData === "string"
        ? verifyInitData(body.initData, botToken)
        : body.widget && typeof body.widget === "object"
          ? verifyLoginWidget(body.widget as Record<string, unknown>, botToken)
          : null;
    if (!owner(user)) return c.json(PRIVATE, 403);
    startSession(c, user.id);
    return c.json({ name: user.firstName });
  });

  api.post("/auth/logout", (c) => {
    deleteCookie(c, SESSION_COOKIE, { path: "/" });
    return c.json({ ok: true });
  });

  // Local development has no Telegram in front of it, so the owner can sign in directly.
  if (!production) {
    api.post("/auth/dev", (c) => {
      startSession(c, ownerId);
      return c.json({ name: "Owner" });
    });
  }

  api.use("*", async (c, next) => {
    const header = c.req.header("authorization");
    const fromTelegram = header?.startsWith("tma ")
      ? verifyInitData(header.slice(4), botToken)
      : null;
    const userId = fromTelegram?.id ?? readSession(cookie(c.req.header("cookie")), botToken);
    if (userId !== ownerId) return c.json(PRIVATE, 401);
    c.set("userId", userId);
    await next();
  });

  api.get("/me", (c) => c.json({ id: c.get("userId") }));

  api.get("/applications", async (c) => {
    const records = await repo.recentJobs(APPLICATION_LIMIT);
    return c.json({ applications: records.map(applicationSummary) });
  });

  api.notFound((c) => c.json({ error: "Not found." }, 404));
  return api;
}
