import { describe, expect, it } from "vitest";
import { DEFAULT_EXTRACT_MODEL, EnvError, loadEnv } from "./env.js";

const base = {
  TELEGRAM_BOT_TOKEN: "123456:ABCdefGHIjklMNOpqrSTUvwxYZ0123456789",
  OWNER_TELEGRAM_ID: "123456789",
  OPENROUTER_API_KEY: "sk-or-v1-test-key-not-real-000000",
};

const production = {
  ...base,
  NODE_ENV: "production",
  TELEGRAM_WEBHOOK_SECRET: "a".repeat(32),
  PUBLIC_URL: "https://snapapply.onrender.com",
  SUPABASE_URL: "https://abc.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "service-role-key",
};

function issuesOf(source: Record<string, string>): string[] {
  try {
    loadEnv(source);
  } catch (err) {
    if (err instanceof EnvError) return err.issues;
    throw err;
  }
  return [];
}

describe("loadEnv", () => {
  it("parses a minimal development env with defaults", () => {
    const env = loadEnv(base);
    expect(env.NODE_ENV).toBe("development");
    expect(env.OWNER_TELEGRAM_ID).toBe(123456789);
    expect(env.PORT).toBe(3000);
    expect(env.SUPABASE_URL).toBeUndefined();
    expect(env.MODEL_EXTRACT).toBe(DEFAULT_EXTRACT_MODEL);
  });

  it("treats empty strings as unset", () => {
    const env = loadEnv({ ...base, SUPABASE_URL: "", SUPABASE_SERVICE_ROLE_KEY: "" });
    expect(env.SUPABASE_URL).toBeUndefined();
  });

  it("rejects a malformed token and owner id", () => {
    const issues = issuesOf({ TELEGRAM_BOT_TOKEN: "nope", OWNER_TELEGRAM_ID: "abc" });
    expect(issues.some((i) => i.startsWith("TELEGRAM_BOT_TOKEN"))).toBe(true);
    expect(issues.some((i) => i.startsWith("OWNER_TELEGRAM_ID"))).toBe(true);
  });

  it("requires Supabase URL and key together", () => {
    const issues = issuesOf({ ...base, SUPABASE_URL: "https://abc.supabase.co" });
    expect(issues).toEqual([expect.stringContaining("SUPABASE_SERVICE_ROLE_KEY")]);
  });

  it("accepts a complete production env", () => {
    expect(loadEnv(production).NODE_ENV).toBe("production");
  });

  it("requires webhook and database settings in production", () => {
    const issues = issuesOf({ ...base, NODE_ENV: "production" });
    for (const key of [
      "TELEGRAM_WEBHOOK_SECRET",
      "PUBLIC_URL",
      "SUPABASE_URL",
      "SUPABASE_SERVICE_ROLE_KEY",
    ]) {
      expect(issues).toContain(`${key}: required in production`);
    }
  });

  it("rejects a short webhook secret and a non-https public url", () => {
    const issues = issuesOf({
      ...production,
      TELEGRAM_WEBHOOK_SECRET: "short",
      PUBLIC_URL: "http://example.com",
    });
    expect(issues.some((i) => i.startsWith("TELEGRAM_WEBHOOK_SECRET"))).toBe(true);
    expect(issues.some((i) => i.startsWith("PUBLIC_URL"))).toBe(true);
  });
});
