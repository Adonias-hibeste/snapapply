import { describe, expect, it } from "vitest";
import { linkTokenHash, parseLinkPayload } from "./accounts.js";

describe("parseLinkPayload", () => {
  it("reads a well-formed link token", () => {
    expect(parseLinkPayload("link_AAAAAAAAAAAAAAAAAAAAAA")).toBe("AAAAAAAAAAAAAAAAAAAAAA");
  });

  it("rejects anything else", () => {
    for (const p of [
      "",
      "link_",
      "link_short",
      "hello",
      "link_AAAAAAAAAAAAAAAAAAAAAA!",
      "xlink_AAAAAAAAAAAAAAAAAAAAAA",
    ]) {
      expect(parseLinkPayload(p)).toBeNull();
    }
  });
});

describe("linkTokenHash", () => {
  it("is the hex SHA-256 of the token", () => {
    expect(linkTokenHash("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });
});
