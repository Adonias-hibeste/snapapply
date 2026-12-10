import { describe, expect, it } from "vitest";
import type { AiProvider } from "../provider.js";
import { buildSuggestText, Grounding, groundSuggestions, suggestFromSource } from "./suggest.js";

const cv = `Ada Example
Mobile developer · ada@example.test · +251 900 000 000
Skills: Flutter, Firebase, Swift

Projects
Fitly – Built a workout tracker in Flutter with offline sync.
Reached 2,000 active users in six months.
https://fitly.example`;

const project = {
  title: "Fitly",
  built: "Built a workout tracker in Flutter with offline sync.",
  problem: "",
  result: "Reached 2,000 active users in six months.",
  role: "",
  client: "",
  period: "",
  stack: ["Flutter", "Kubernetes"],
  tags: ["Fitness", "flutter"],
  links: [
    { label: "Live", url: "https://fitly.example" },
    { label: "Store", url: "https://made-up.example" },
  ],
  evidence: "Fitly – Built a workout tracker in Flutter with offline sync.",
};
const fact = (value: string, evidence = value) => ({
  section: "skills" as const,
  grouping: "",
  label: "",
  value,
  is_private: false,
  evidence,
});

describe("Grounding", () => {
  const g = new Grounding(cv);

  it("matches quotes across line breaks and case", () => {
    expect(g.quoted("reached 2,000 active users")).toBe(true);
    expect(g.quoted("Reached 5,000 active users")).toBe(false);
  });

  it("refuses sentences with numbers the source does not have", () => {
    expect(g.supports("Reached 2000 active users")).toBe(true);
    expect(g.supports("Reached 20,000 active users")).toBe(false);
  });

  it("refuses sentences with new claims", () => {
    expect(g.supports("Led a team building a fintech platform")).toBe(false);
  });
});

describe("groundSuggestions", () => {
  it("keeps what the source says and drops the rest", () => {
    const { projects } = groundSuggestions({ projects: [project], facts: [] }, cv);
    expect(projects).toHaveLength(1);
    expect(projects[0]).toMatchObject({
      title: "Fitly",
      result: "Reached 2,000 active users in six months.",
      stack: ["Flutter"],
      tags: ["fitness", "flutter"],
      links: [{ label: "Live", url: "https://fitly.example" }],
    });
  });

  it("empties an invented result instead of passing it on", () => {
    const invented = { ...project, result: "Reached 50,000 users and raised funding." };
    expect(groundSuggestions({ projects: [invented], facts: [] }, cv).projects[0]?.result).toBe("");
  });

  it("drops a project whose evidence is not in the source", () => {
    const fake = { ...project, title: "Bankly", evidence: "Bankly – a banking app" };
    expect(groundSuggestions({ projects: [fake], facts: [] }, cv).projects).toEqual([]);
  });

  it("keeps only facts written in the source", () => {
    const { facts } = groundSuggestions(
      {
        projects: [],
        facts: [fact("Flutter", "Skills: Flutter"), fact("Kotlin", "Skills: Kotlin")],
      },
      cv,
    );
    expect(facts.map((f) => f.value)).toEqual(["Flutter"]);
  });
});

describe("buildSuggestText", () => {
  it("lists what the library already has and fences the source", () => {
    const text = buildSuggestText("CV text", "cv", { projectTitles: ["Fitly"], factValues: [] });
    expect(text).toContain("- project: Fitly");
    expect(text).toContain("<source>\nCV text\n</source>");
  });
});

describe("suggestFromSource", () => {
  it("counts what grounding dropped", async () => {
    const provider: AiProvider = {
      generateStructured: () =>
        Promise.resolve({
          data: { projects: [project], facts: [fact("Flutter", "Flutter"), fact("Go")] } as never,
          model: "test",
          usage: { inputTokens: 1, outputTokens: 1, costUsd: 0.001 },
          latencyMs: 5,
        }),
    };
    const result = await suggestFromSource(provider, "test", {
      text: cv,
      kind: "cv",
      existing: { projectTitles: [], factValues: [] },
    });
    expect(result.suggestions.facts).toHaveLength(1);
    expect(result.dropped).toBe(1);
  });
});
