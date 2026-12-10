import { z } from "zod";
import { Hono, type Context } from "hono";
import { deleteCookie, setCookie } from "hono/cookie";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Repository } from "@applyvue/core/repository";
import { applyStatus, isStatus, snoozeFollowup } from "../bot/tracking.js";
import {
  createSession,
  readSession,
  SESSION_COOKIE,
  SESSION_SECONDS,
  verifyInitData,
  verifyLoginWidget,
  type TelegramUser,
} from "./auth.js";
import { applicationDetail, applicationSummary, computeStats } from "./views.js";
import { PACKAGE_ROOT } from "../paths.js";

export interface ApiDeps {
  botToken: string;
  botUsername: string;
  ownerId: number;
  repo: Repository;
  production: boolean;
  // Demo mode shows fictional data and says so on screen.
  demo?: boolean;
  // Drafts a follow-up and sends it to the owner's Telegram chat. Missing where there is no bot.
  draftFollowUp?: (id: string) => Promise<void>;
  now?: () => Date;
}

type Env = { Variables: { userId: number } };

const PRIVATE = { error: "This app is private." } as const;
const APPLICATION_LIMIT = 200;
// Written by hand from the latest evaluation runs, see docs/EVALS.md.
const EVALS_FILE = join(PACKAGE_ROOT, "evals", "results.json");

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

  const now = deps.now ?? (() => new Date());

  api.get("/config", (c) => c.json({ botUsername: deps.botUsername, demo: deps.demo ?? false }));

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

  api.get("/applications/:id", async (c) => {
    const record = await repo.getJob(c.req.param("id"));
    if (!record) return c.json({ error: "This application no longer exists." }, 404);
    const [events, settings] = await Promise.all([repo.statusEvents(), repo.getSettings()]);
    return c.json(applicationDetail(record, events, settings.connectionNoteLimit));
  });

  api.patch("/applications/:id", async (c) => {
    const body: { status?: unknown } = await c.req.json<{ status?: unknown }>().catch(() => ({}));
    if (typeof body.status !== "string" || !isStatus(body.status)) {
      return c.json({ error: "Unknown status." }, 400);
    }
    const record = await repo.getJob(c.req.param("id"));
    if (!record) return c.json({ error: "This application no longer exists." }, 404);
    const message = await applyStatus(repo, record, body.status, now());
    const updated = await repo.getJob(record.id);
    return c.json({ message, application: updated ? applicationSummary(updated) : null });
  });

  api.post("/applications/:id/snooze", async (c) => {
    const record = await repo.getJob(c.req.param("id"));
    if (record?.status !== "sent") {
      return c.json({ error: "This application is not waiting for an answer." }, 409);
    }
    const due = await snoozeFollowup(repo, record.id, now());
    return c.json({ followupDueAt: due.toISOString() });
  });

  api.post("/applications/:id/follow-up", async (c) => {
    if (!deps.draftFollowUp) {
      return c.json(
        { error: "Follow-ups are drafted by the bot, which is not running here." },
        503,
      );
    }
    const record = await repo.getJob(c.req.param("id"));
    if (!record) return c.json({ error: "This application no longer exists." }, 404);
    // The draft takes a while and arrives in Telegram, so the app does not wait for it.
    void deps.draftFollowUp(record.id);
    return c.json({ ok: true }, 202);
  });

  api.get("/follow-ups", async (c) => {
    const records = await repo.sentJobs();
    return c.json({ followUps: records.map(applicationSummary) });
  });

  api.get("/stats", async (c) => {
    const today = now();
    const monthStart = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1));
    const [records, events, cost] = await Promise.all([
      repo.recentJobs(1000),
      repo.statusEvents(),
      repo.costSince(monthStart),
    ]);
    return c.json(computeStats(records, events, today, cost));
  });

  api.get("/settings", async (c) => {
    const { followupDays, connectionNoteLimit, defaultTone, timezone } = await repo.getSettings();
    return c.json({ followupDays, connectionNoteLimit, defaultTone, timezone });
  });

  // Same limits as the bot's /settings command.
  const settingsPatch = z
    .object({
      followupDays: z.number().int().min(1).max(60),
      connectionNoteLimit: z.number().int().min(50).max(300),
      defaultTone: z.enum(["neutral", "warm", "formal", "confident"]),
    })
    .partial()
    .strict();

  api.patch("/settings", async (c) => {
    const parsed = settingsPatch.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: "Those settings are out of range." }, 400);
    // Only the keys that were sent, so nothing is overwritten with undefined.
    await repo.updateSettings(
      Object.fromEntries(Object.entries(parsed.data).filter(([, v]) => v !== undefined)),
    );
    const { followupDays, connectionNoteLimit, defaultTone, timezone } = await repo.getSettings();
    return c.json({ followupDays, connectionNoteLimit, defaultTone, timezone });
  });

  api.get("/evals", (c) => {
    try {
      return c.json(JSON.parse(readFileSync(EVALS_FILE, "utf8")) as unknown);
    } catch {
      return c.json({ error: "No evaluation results yet." }, 404);
    }
  });

  api.notFound((c) => c.json({ error: "Not found." }, 404));
  return api;
}
