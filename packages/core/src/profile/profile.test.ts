import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { findBanned, parseBanned } from "./banned.js";
import { parseProfile } from "./facts.js";
import { parseProofs } from "./proofs.js";
import { addSample, parseStyle, setGuide } from "./style.js";

const me = `# Profile
<!-- - Hidden: comment -->
## Identity
- Name: Test Person
- Title: Developer [VERIFY]
## Experience
### Acme
- Type: Contract
- Dates: (add)
## Private (never put in drafts)
- Phone: +251 900 000 000
- Address: (optional)
`;

describe("parseProfile", () => {
  const profile = parseProfile(me);

  it("separates confirmed facts from unconfirmed ones", () => {
    expect(profile.facts.map((f) => f.id)).toEqual(["identity.name", "experience.acme.type"]);
    expect(profile.facts[1]?.section).toBe("Experience > Acme");
    expect(profile.unverified.map((f) => f.text)).toEqual(["Title: Developer"]);
  });

  it("keeps private values out of the facts", () => {
    expect(profile.privateValues).toEqual(["+251 900 000 000"]);
    expect(JSON.stringify(profile.facts)).not.toContain("251");
  });

  it("finds no usable facts in the untouched template", async () => {
    const template = await readFile(
      new URL("../../../../apps/bot/profile.example/me.md", import.meta.url),
      "utf8",
    );
    expect(parseProfile(template).facts).toEqual([]);
  });
});

describe("parseProofs", () => {
  it("drops proofs and fields that are not confirmed", () => {
    const proofs = parseProofs(`
## good
- Project: LeadDesk
- Tags: ai, whatsapp
- What I built: a sales agent
- Result: (add)
## unconfirmed
- What I built: something [VERIFY]
`);
    expect(proofs).toEqual([
      { id: "good", project: "LeadDesk", tags: ["ai", "whatsapp"], built: "a sales agent" },
    ]);
  });
});

describe("banned phrases", () => {
  const phrases = parseBanned(
    "## Phrases\n- I am thrilled/excited to apply\n- I'd love to\n- leverage\n## Rules\n- No em dashes\n",
  );

  it("expands alternatives and ignores the rules section", () => {
    expect(phrases).toEqual([
      "I am thrilled to apply",
      "I am excited to apply",
      "I'd love to",
      "leverage",
    ]);
  });

  it("matches despite case, punctuation and curly apostrophes", () => {
    expect(findBanned("I AM excited, to apply. I’d love to talk", phrases)).toEqual([
      "I am excited to apply",
      "I'd love to",
    ]);
    expect(findBanned("We leveraged nothing", phrases)).toEqual([]);
  });
});

describe("style file", () => {
  const base =
    "# Style\n\n## My rules\n\n- short\n\n## Samples\n\n<!--\n### sample-01\n```\nexample\n```\n-->\n\n## Style guide\n\n- Greetings: (generated)\n";

  it("ignores the commented example and placeholder guide", () => {
    expect(parseStyle(base)).toEqual({ rules: ["short"], samples: [], guide: "" });
  });

  it("appends samples and replaces the guide without touching rules", () => {
    const once = addSample(base, { channel: "email", text: "Hi there\n```code```" });
    const twice = addSample(once, { channel: null, text: "Second one" });
    const done = parseStyle(setGuide(twice, "- Greetings: Hi"));
    expect(done.samples).toEqual([
      { channel: "email", text: "Hi there\n'''code'''" },
      { channel: null, text: "Second one" },
    ]);
    expect(done.rules).toEqual(["short"]);
    expect(done.guide).toBe("- Greetings: Hi");
  });
});
