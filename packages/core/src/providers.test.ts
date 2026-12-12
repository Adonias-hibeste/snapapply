import { describe, expect, it } from "vitest";
import { PROVIDERS } from "./providers.js";

describe("PROVIDERS", () => {
  it("has unique names and https policy links", () => {
    expect(new Set(PROVIDERS.map((p) => p.name)).size).toBe(PROVIDERS.length);
    for (const p of PROVIDERS) expect(p.policyUrl).toMatch(/^https:\/\//);
  });

  it("names every service the code sends data to", () => {
    const names = PROVIDERS.map((p) => p.name).join(" ");
    for (const s of ["Supabase", "OpenRouter", "Resend", "Paddle", "Telegram", "Google"]) {
      expect(names).toContain(s);
    }
  });

  it("uses no em dashes (house style)", () => {
    expect(JSON.stringify(PROVIDERS)).not.toMatch(/—/);
  });
});
