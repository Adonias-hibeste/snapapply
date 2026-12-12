import { describe, expect, it } from "vitest";
import { sameOrigin } from "./origin";

const req = (h: Record<string, string>) =>
  new Request("http://localhost:3100/api/ai/edit", { method: "POST", headers: h });

describe("sameOrigin", () => {
  it("accepts this site", () => {
    expect(sameOrigin(req({ origin: "http://localhost:3100", host: "localhost:3100" }))).toBe(true);
  });
  it("uses the forwarded host behind a proxy", () => {
    expect(
      sameOrigin(
        req({
          origin: "https://app.example.test",
          host: "internal:3000",
          "x-forwarded-host": "app.example.test",
        }),
      ),
    ).toBe(true);
  });
  it("refuses another site", () => {
    expect(sameOrigin(req({ origin: "https://evil.example", host: "localhost:3100" }))).toBe(false);
    expect(sameOrigin(req({ origin: "null", host: "localhost:3100" }))).toBe(false);
  });
  it("refuses a cross-site request without Origin", () => {
    expect(sameOrigin(req({ host: "localhost:3100", "sec-fetch-site": "cross-site" }))).toBe(false);
    expect(sameOrigin(req({ host: "localhost:3100" }))).toBe(true);
  });
});
