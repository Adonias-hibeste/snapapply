import { describe, expect, it } from "vitest";
import {
  factsFromMarkdown,
  libraryToProfile,
  newKey,
  projectGaps,
  projectsFromProofs,
} from "./library.js";
import { parseProfile } from "./profile/facts.js";
import { parseProofs } from "./profile/proofs.js";

const me = `# Profile
<!-- - Hidden: comment -->
## Identity
- Name: Test Person
- Title: Developer [VERIFY]
## Skills
### AI
- RAG
- RAG
## Experience
### Acme
- Type: Contract
- Dates: (add)
## Rates and availability
- Hourly rate: $40
## Private (never put in drafts)
- Phone: +251 900 000 000
- Address: (optional)
`;

const proofs = `# Proof points
## acme-app
- Project: Acme app
- Tags: mobile, flutter
- Problem: (add)
- What I built: Booking app
- Result: 2,000 users
- Link: https://acme.example
## empty
- Project: Empty
- What I built: (add)
`;

describe("factsFromMarkdown", () => {
  const facts = factsFromMarkdown(me);

  it("keeps the fact ids drafts already cite", () => {
    const old = parseProfile(me);
    const { profile } = libraryToProfile(facts, []);
    expect(profile.facts).toEqual(old.facts);
    expect(profile.unverified).toEqual(old.unverified);
    expect(profile.privateValues).toEqual(old.privateValues);
  });

  it("maps headings to sections and keeps private facts apart", () => {
    expect(facts.find((f) => f.label === "Hourly rate")?.section).toBe("rates");
    expect(facts.find((f) => f.label === "Phone")).toMatchObject({
      key: "private.phone",
      isPrivate: true,
    });
  });

  it("marks [VERIFY] lines as drafts", () => {
    expect(facts.find((f) => f.label === "Title")?.status).toBe("draft");
  });

  it("gives repeated lines distinct keys", () => {
    expect(facts.filter((f) => f.value === "RAG").map((f) => f.key)).toEqual([
      "skills.ai.rag",
      "skills.ai.rag-2",
    ]);
  });
});

describe("projectsFromProofs", () => {
  it("round-trips to the proofs the drafter used before", () => {
    const { proofs: back } = libraryToProfile([], projectsFromProofs(proofs));
    expect(back).toEqual(parseProofs(proofs));
  });
});

describe("libraryToProfile", () => {
  it("leaves out draft projects", () => {
    const [project] = projectsFromProofs(proofs);
    if (!project) throw new Error("no project");
    expect(libraryToProfile([], [{ ...project, status: "draft" }]).proofs).toEqual([]);
  });
});

describe("projectGaps", () => {
  it("lists what is missing", () => {
    expect(
      projectGaps({ built: "App", problem: "", result: "Done", links: [], tags: ["x"] }),
    ).toEqual(["problem", "links"]);
  });
});

describe("newKey", () => {
  it("avoids taken keys", () => {
    expect(newKey(["skills", "AI", "RAG"], ["skills.ai.rag"])).toBe("skills.ai.rag-2");
  });
});
