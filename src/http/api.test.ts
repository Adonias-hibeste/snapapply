import { createHash, createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { MemoryRepository } from "../db/memoryRepository.js";
import { testJob } from "../pipeline/testJob.js";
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

function setup(production = true) {
  const repo = new MemoryRepository();
  const web = createWeb({
    botToken: TOKEN,
    botUsername: "snapapply_test_bot",
    ownerId: OWNER,
    repo,
    production,
    appDir: "/nonexistent",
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
});
