import { describe, expect, it } from "vitest";
import { displayName, escapeHtml } from "./mail.js";

describe("mail", () => {
  it("keeps display names safe for the From header", () => {
    expect(displayName('Lena "Okafor" <x@y>')).toBe("Lena Okafor xy via Applyvue");
    expect(displayName("")).toBe("Applyvue");
  });
  it("escapes HTML", () => {
    expect(escapeHtml(`<a href="x">&'`)).toBe("&#60;a href=&#34;x&#34;&#62;&#38;&#39;");
  });
});
