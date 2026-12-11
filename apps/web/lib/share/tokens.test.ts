import { describe, expect, it } from "vitest";
import {
  CODE,
  TOKEN,
  isBot,
  linkToken,
  signCode,
  signCodeHash,
  tokenHash,
  visitorId,
} from "./tokens";

describe("proof link tokens", () => {
  it("derives a 128-bit token per link that only the secret can make", () => {
    const token = linkToken("secret", "aaaaaaaa-0000-4000-8000-000000000001");
    expect(token).toMatch(TOKEN);
    expect(linkToken("secret", "aaaaaaaa-0000-4000-8000-000000000001")).toBe(token);
    expect(linkToken("other", "aaaaaaaa-0000-4000-8000-000000000001")).not.toBe(token);
    expect(linkToken("secret", "aaaaaaaa-0000-4000-8000-000000000002")).not.toBe(token);
  });

  it("gives a deal link a different token from a proof link with the same id", () => {
    const id = "aaaaaaaa-0000-4000-8000-000000000001";
    expect(linkToken("secret", id, "deal")).toMatch(TOKEN);
    expect(linkToken("secret", id, "deal")).not.toBe(linkToken("secret", id));
    expect(linkToken("secret", id, "proof")).toBe(linkToken("secret", id));
  });

  it("stores the SHA-256 as bytea text", () => {
    expect(tokenHash("a")).toBe(
      "\\xca978112ca1bbdcafac231b39a23dc4da786eff8147c4e72b9807785afee48bb",
    );
  });

  it("hashes visitors without keeping the address", () => {
    const id = visitorId("secret", "203.0.113.9", "Firefox");
    expect(id).toMatch(/^[0-9a-f]{32}$/);
    expect(id).not.toContain("203");
    expect(visitorId("secret", "203.0.113.9", "Safari")).not.toBe(id);
  });

  it("spots link previews and crawlers", () => {
    expect(isBot("TelegramBot (like TwitterBot)")).toBe(true);
    expect(isBot("LinkedInBot/1.0")).toBe(true);
    expect(isBot("")).toBe(true);
    expect(isBot("Mozilla/5.0 (Macintosh) AppleWebKit Safari/605.1.15")).toBe(false);
  });
});

describe("signing codes", () => {
  it("are six digits", () => {
    for (let i = 0; i < 50; i++) expect(signCode()).toMatch(CODE);
  });

  it("are stored as a keyed hash tied to the version and the email", () => {
    const h = signCodeHash("secret", "v1", " Mara@Acme.test ", "123456");
    expect(h).toMatch(/^\\x[0-9a-f]{64}$/);
    expect(signCodeHash("secret", "v1", "mara@acme.test", "123456")).toBe(h);
    expect(signCodeHash("secret", "v2", "mara@acme.test", "123456")).not.toBe(h);
    expect(signCodeHash("secret", "v1", "other@acme.test", "123456")).not.toBe(h);
    expect(signCodeHash("other", "v1", "mara@acme.test", "123456")).not.toBe(h);
  });
});
