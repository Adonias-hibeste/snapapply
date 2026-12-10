import { describe, expect, it } from "vitest";
import { linkTokenHash, parseLinkPayload, parseProjectNote } from "./accounts.js";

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

describe("parseProjectNote", () => {
  it("reads /project and 'new project:' messages", () => {
    expect(parseProjectNote("/project Built a salon booking app")).toBe(
      "Built a salon booking app",
    );
    expect(parseProjectNote("/project@Snap_Apply_bot Built it\nwith Flutter")).toBe(
      "Built it\nwith Flutter",
    );
    expect(parseProjectNote("New project: Trackly, a gym app")).toBe("Trackly, a gym app");
    expect(parseProjectNote("/project")).toBe("");
  });

  it("ignores everything else", () => {
    expect(parseProjectNote("Senior Flutter developer wanted, new project: fintech")).toBeNull();
    expect(parseProjectNote("/projects")).toBeNull();
  });
});
