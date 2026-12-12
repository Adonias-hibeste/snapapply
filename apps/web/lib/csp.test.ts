import { describe, expect, it } from "vitest";
import { contentSecurityPolicy } from "./csp";

describe("contentSecurityPolicy", () => {
  const prod = contentSecurityPolicy("abc", "https://xyz.supabase.co/", false);

  it("lets scripts run only with the nonce", () => {
    expect(prod).toContain("script-src 'self' 'nonce-abc' 'strict-dynamic';");
    expect(prod).not.toContain("unsafe-eval");
    expect(prod).not.toMatch(/script-src[^;]*unsafe-inline/);
    expect(prod).toContain("style-src 'self' 'unsafe-inline'");
  });

  it("allows Supabase and Paddle's checkout, nothing else", () => {
    expect(prod).toContain(
      "img-src 'self' blob: data: https://xyz.supabase.co https://*.paddle.com;",
    );
    expect(prod).toContain("connect-src 'self' https://xyz.supabase.co https://*.paddle.com;");
    expect(prod).toContain("frame-src https://*.paddle.com;");
    expect(prod).toContain("frame-ancestors 'none'");
    expect(prod).toContain("upgrade-insecure-requests");
  });

  it("relaxes only what development needs", () => {
    const dev = contentSecurityPolicy("abc", "http://127.0.0.1:54421", true);
    expect(dev).toContain("'unsafe-eval'");
    expect(dev).toContain("ws:");
    expect(dev).not.toContain("upgrade-insecure-requests");
  });
});
