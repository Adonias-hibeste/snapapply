import { describe, expect, it } from "vitest";
import { htmlToText, projectPages } from "./html.js";
import { checkUrl, isPublicAddress } from "./safeFetch.js";

describe("isPublicAddress", () => {
  it.each([
    "127.0.0.1",
    "10.1.2.3",
    "172.20.0.1",
    "192.168.1.9",
    "169.254.169.254",
    "100.64.0.1",
    "0.0.0.0",
    "::1",
    "fd00::1",
    "fe80::1",
    "::ffff:10.0.0.1",
    "::ffff:127.0.0.1",
  ])("refuses %s", (ip) => {
    expect(isPublicAddress(ip)).toBe(false);
  });

  it.each(["8.8.8.8", "104.16.1.1", "2606:4700::1111"])("allows %s", (ip) => {
    expect(isPublicAddress(ip)).toBe(true);
  });
});

describe("checkUrl", () => {
  it("refuses other schemes, ports, private hosts and passwords", () => {
    expect(() => checkUrl("file:///etc/passwd")).toThrow();
    expect(() => checkUrl("http://127.0.0.1/")).toThrow();
    expect(() => checkUrl("http://[::1]/")).toThrow();
    expect(() => checkUrl("http://localhost:3000/")).toThrow();
    expect(() => checkUrl("https://site.example:8443/")).toThrow();
    expect(() => checkUrl("https://user:pw@site.example/")).toThrow();
  });

  it("allows ordinary web addresses", () => {
    expect(checkUrl("https://ada.example/work").hostname).toBe("ada.example");
  });
});

describe("htmlToText", () => {
  const html = `<html><head><title>Ada &amp; Co</title><script>alert(1)</script></head>
  <body><nav><a href="/">Home</a></nav><h1>Fitly</h1><p>A workout tracker&nbsp;in Flutter.</p>
  <a href="https://apps.apple.com/app/fitly">App Store</a> <a href="/projects/fitly">More</a>
  <img src="x.png" alt="Fitly screenshot"></body></html>`;
  const page = htmlToText(html, "https://ada.example/");

  it("keeps text and link addresses, drops scripts", () => {
    expect(page.title).toBe("Ada & Co");
    expect(page.text).toContain("Fitly");
    expect(page.text).toContain("A workout tracker in Flutter.");
    expect(page.text).toContain("App Store (https://apps.apple.com/app/fitly)");
    expect(page.text).toContain("Fitly screenshot");
    expect(page.text).not.toContain("alert");
  });

  it("finds the site's project pages", () => {
    expect(projectPages(page.links, "https://ada.example/")).toEqual([
      "https://ada.example/projects/fitly",
    ]);
  });
});
