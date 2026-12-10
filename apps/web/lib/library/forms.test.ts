import { describe, expect, it } from "vitest";
import { readLinks, splitList, splitTags } from "./forms";

describe("splitList", () => {
  it("trims, drops blanks and repeats", () => {
    expect(splitList("Flutter, Firebase,  , flutter\nDart")).toEqual([
      "Flutter",
      "Firebase",
      "Dart",
    ]);
  });
});

describe("splitTags", () => {
  it("lower-cases and joins words", () => {
    expect(splitTags("Real Estate, AI agent")).toEqual(["real-estate", "ai-agent"]);
  });
});

describe("readLinks", () => {
  it("skips empty rows and names links by their site", () => {
    expect(readLinks(["", "Demo"], ["https://www.acme.example/app", ""])).toEqual([
      { label: "acme.example", url: "https://www.acme.example/app" },
    ]);
  });

  it("refuses addresses that are not web links", () => {
    expect(readLinks([""], ["javascript:alert(1)"])).toBe(
      "Links must start with https:// or http://",
    );
    expect(typeof readLinks([""], ["not a link"])).toBe("string");
  });
});
