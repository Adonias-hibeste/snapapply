import { createHash, createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { MemoryRepository } from "@applyvue/db/memoryRepository";
import { testJob } from "@applyvue/core/pipeline/testJob";
import { demoRepository } from "@applyvue/db/seed";
import { createWeb } from "./web.js";

const TOKEN = "123456:TEST-token-that-is-long-enough-xyz";
const OWNER = 111;

function login(id: number): Record<string, string> {
  const fields: Record<string, string> = {
    id: String(id),
    first_name: "Sam",
    auth_date: String(Math.floor(Date.now() / 1000)),
  };
  const check = Object.keys(fields)
    .sort()
    .map((k) => `${k}=${fields[k] ?? ""}`)
    .join("\n");
  const secret = createHash("sha256").update(TOKEN).digest();
  return { ...fields, hash: createHmac("sha256", secret).update(check).digest("hex") };
}

function setup(production = true, repo = new MemoryRepository()) {
  const web = createWeb({
    botToken: TOKEN,
    botUsername: "applyvue_test_bot",
    ownerId: OWNER,
    repo,
    production,
    appDir: "/nonexistent",
    now: () => new Date("2026-12-09T12:00:00Z"),
  });
  const call = (path: string, init?: RequestInit) =>
    web.fetch(new Request(`http://localhost${path}`, init));
  return { repo, call };
}

const post = (body: unknown): RequestInit => ({
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});

describe("app api", () => {
  it("refuses requests without a session", async () => {
    const { call } = setup();
    const res = await call("/api/applications");
    expect(res.status).toBe(401);
  });

  it("lets the owner sign in with Telegram and read applications", async () => {
    const { call, repo } = setup();
    await repo.createJob(testJob());
    const res = await call("/api/auth/telegram", post({ widget: login(OWNER) }));
    expect(res.status).toBe(200);
    const cookie = res.headers.get("set-cookie") ?? "";
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/Secure/i);

    const list = await call("/api/applications", {
      headers: { cookie: cookie.split(";")[0] ?? "" },
    });
    const body = (await list.json()) as { applications: { company: string; status: string }[] };
    expect(body.applications).toEqual([
      expect.objectContaining({ company: "Kifiya Ledger Labs", status: "drafted" }),
    ]);
  });

  it("refuses a valid Telegram login from anyone but the owner", async () => {
    const { call } = setup();
    const res = await call("/api/auth/telegram", post({ widget: login(222) }));
    expect(res.status).toBe(403);
    expect(res.headers.get("set-cookie")).toBeNull();
  });

  it("offers the development sign-in only outside production", async () => {
    expect((await setup(true).call("/api/auth/dev", post({}))).status).toBe(401);
    expect((await setup(false).call("/api/auth/dev", post({}))).status).toBe(200);
  });

  async function signedIn(repo?: MemoryRepository) {
    const ctx = setup(true, repo);
    const res = await ctx.call("/api/auth/telegram", post({ widget: login(OWNER) }));
    const cookie = (res.headers.get("set-cookie") ?? "").split(";")[0] ?? "";
    const as = (path: string, init: RequestInit = {}) => {
      const headers = new Headers(init.headers);
      headers.set("cookie", cookie);
      return ctx.call(path, { ...init, headers });
    };
    return { ...ctx, as };
  }

  it("shows one application with its versions and timeline", async () => {
    const repo = await demoRepository(new Date("2026-12-09T12:00:00Z"));
    const { as } = await signedIn(repo);
    const list = (await (await as("/api/applications")).json()) as {
      applications: { id: string; company: string }[];
    };
    const kestrel = list.applications.find((a) => a.company === "Kestrel Pay");
    const detail = (await (await as(`/api/applications/${kestrel?.id ?? ""}`)).json()) as {
      versions: { number: number; instruction: string | null }[];
      timeline: { label: string }[];
    };
    expect(detail.versions.map((v) => v.number)).toEqual([1, 2]);
    expect(detail.versions[1]?.instruction).toContain("shorter");
    expect(detail.timeline.map((t) => t.label)).toEqual(
      expect.arrayContaining(["Post read", "First draft", "Marked sent", "Marked interview"]),
    );
  });

  it("changes a status and sets the follow-up date when sent", async () => {
    const { as, repo } = await signedIn();
    const record = await repo.createJob(testJob());
    const res = await as(`/api/applications/${record.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ status: "sent" }),
    });
    const body = (await res.json()) as { application: { status: string; followupDueAt: string } };
    expect(body.application.status).toBe("sent");
    expect(body.application.followupDueAt).toBe("2026-12-14T12:00:00.000Z");
    const bad = await as(`/api/applications/${record.id}`, {
      method: "PATCH",
      body: JSON.stringify({ status: "lost" }),
    });
    expect(bad.status).toBe(400);
  });

  it("explains that follow-ups need the bot when it is not running", async () => {
    const { as, repo } = await signedIn();
    const record = await repo.createJob(testJob());
    const res = await as(`/api/applications/${record.id}/follow-up`, { method: "POST" });
    expect(res.status).toBe(503);
  });

  it("returns stats and evaluation results", async () => {
    const repo = await demoRepository(new Date("2026-12-09T12:00:00Z"));
    const { as } = await signedIn(repo);
    const stats = (await (await as("/api/stats")).json()) as {
      totals: { applications: number; sent: number; replied: number; offers: number };
      perWeek: unknown[];
    };
    expect(stats.totals).toEqual(
      expect.objectContaining({ applications: 21, sent: 20, replied: 11, offers: 1 }),
    );
    expect(stats.perWeek).toHaveLength(8);
    const evals = (await (await as("/api/evals")).json()) as { endToEnd: { posts: number } };
    expect(evals.endToEnd.posts).toBe(16);
  });

  it("reads and changes settings within the bot's limits", async () => {
    const { as } = await signedIn();
    const patch = (body: unknown) =>
      as("/api/settings", { method: "PATCH", body: JSON.stringify(body) });
    expect((await patch({ followupDays: 7, defaultTone: "warm" })).status).toBe(200);
    expect((await patch({ followupDays: 90 })).status).toBe(400);
    const settings = (await (await as("/api/settings")).json()) as { followupDays: number };
    expect(settings.followupDays).toBe(7);
  });
});
