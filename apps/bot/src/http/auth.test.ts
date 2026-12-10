import { createHash, createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createSession, readSession, verifyInitData, verifyLoginWidget } from "./auth.js";

const TOKEN = "123456:TEST-token-that-is-long-enough-xyz";
const NOW = 1_800_000_000;

const checkString = (fields: Record<string, string>) =>
  Object.keys(fields)
    .sort()
    .map((k) => `${k}=${fields[k] ?? ""}`)
    .join("\n");

function initData(fields: Record<string, string>, token = TOKEN): string {
  const secret = createHmac("sha256", "WebAppData").update(token).digest();
  const hash = createHmac("sha256", secret).update(checkString(fields)).digest("hex");
  return new URLSearchParams({ ...fields, hash }).toString();
}

function widget(fields: Record<string, string>, token = TOKEN): Record<string, string> {
  const secret = createHash("sha256").update(token).digest();
  return {
    ...fields,
    hash: createHmac("sha256", secret).update(checkString(fields)).digest("hex"),
  };
}

const user = JSON.stringify({ id: 42, first_name: "Sam" });

describe("verifyInitData", () => {
  it("accepts data signed with the bot token", () => {
    const data = initData({ auth_date: String(NOW), user, query_id: "q" });
    expect(verifyInitData(data, TOKEN, NOW)).toEqual({ id: 42, firstName: "Sam" });
  });

  it("accepts data from newer Telegram apps that also send a signature", () => {
    const data = initData({ auth_date: String(NOW), user, signature: "abc_-123" });
    expect(verifyInitData(data, TOKEN, NOW)).toEqual({ id: 42, firstName: "Sam" });
  });

  it("rejects data signed with another token", () => {
    const data = initData({ auth_date: String(NOW), user }, "999:other-token");
    expect(verifyInitData(data, TOKEN, NOW)).toBeNull();
  });

  it("rejects changed data", () => {
    const data = initData({ auth_date: String(NOW), user }).replace("42", "43");
    expect(verifyInitData(data, TOKEN, NOW)).toBeNull();
  });

  it("rejects data older than a day", () => {
    const data = initData({ auth_date: String(NOW - 2 * 86_400), user });
    expect(verifyInitData(data, TOKEN, NOW)).toBeNull();
  });
});

describe("verifyLoginWidget", () => {
  it("accepts a signed login", () => {
    const data = widget({ id: "42", first_name: "Sam", auth_date: String(NOW) });
    expect(verifyLoginWidget(data, TOKEN, NOW)).toEqual({ id: 42, firstName: "Sam" });
  });

  it("rejects a login without a valid hash", () => {
    const data = { ...widget({ id: "42", auth_date: String(NOW) }), id: "7" };
    expect(verifyLoginWidget(data, TOKEN, NOW)).toBeNull();
  });
});

describe("sessions", () => {
  it("reads back a session it created", () => {
    expect(readSession(createSession(42, TOKEN, NOW), TOKEN, NOW + 60)).toBe(42);
  });

  it("rejects an expired, forged or foreign session", () => {
    const session = createSession(42, TOKEN, NOW);
    expect(readSession(session, TOKEN, NOW + 8 * 86_400)).toBeNull();
    expect(readSession(session.replace(/^42/, "43"), TOKEN, NOW)).toBeNull();
    expect(readSession(session, "999:other-token", NOW)).toBeNull();
    expect(readSession(undefined, TOKEN, NOW)).toBeNull();
  });
});
