import { describe, expect, it } from "vitest";
import type { JobExtraction } from "@applyvue/core/pipeline/schema";
import type { AiProvider } from "../provider.js";
import { buildFitText, computeFit, scoreFit, type FitInput, type RawFit } from "./fit.js";

const f = (value: string | null) => ({ value, confidence: 0.9 });
const job: JobExtraction = {
  input_kind: "job_post",
  message_text:
    "We need a Flutter developer with Supabase. Kotlin is a plus. Please do a small unpaid test project first.",
  context: null,
  role: f("Flutter developer"),
  company: f("Acme"),
  contact_name: f(null),
  contact_email: f(null),
  contact_phone: f(null),
  source_url: f(null),
  deadline: f(null),
  channel: "email",
  channel_confidence: 0.9,
  requirements: ["Flutter", "Supabase", "Kotlin"],
  asks: [],
  codes: [],
  budget_text: null,
  first_line_instruction: null,
  screening_questions: [],
  form_fields: [],
  language: "en",
  unreadable: [],
};
const input: FitInput = {
  job,
  facts: [{ id: "fact-1", section: "skills", label: "", value: "Flutter" }],
  projects: [
    {
      id: "proj-1",
      title: "LeadDesk",
      built: "A Flutter app on Supabase",
      result: "",
      stack: ["Flutter", "Supabase"],
      tags: [],
    },
  ],
  today: "2026-12-10",
};
const ids = buildFitText(input).ids;
const req = (
  requirement: string,
  must_have: boolean,
  match: "strong" | "partial" | "none",
  proof_ids: string[] = [],
) => ({
  requirement,
  must_have,
  match,
  proof_ids,
});

describe("buildFitText", () => {
  it("gives the library short ids and keeps the post apart", () => {
    const { text } = buildFitText(input);
    expect(text).toContain('P1 project "LeadDesk"');
    expect(text).toContain("F1 skills: Flutter");
    expect(text).toMatch(/<post>[\s\S]*Flutter developer[\s\S]*<\/post>/);
    expect(ids.get("P1")).toBe("project:proj-1");
  });
});

describe("computeFit", () => {
  it("scores matched must-haves high and explains why", () => {
    const raw: RawFit = {
      requirements: [
        req("Flutter", true, "strong", ["P1"]),
        req("Supabase", true, "strong", ["P1"]),
        req("Kotlin", false, "none"),
      ],
      red_flags: [],
    };
    const fit = computeFit(raw, input, ids);
    expect(fit.score).toBe(80);
    expect(fit.verdict).toBe("apply");
    expect(fit.reasons).toEqual([
      "+ Flutter: LeadDesk",
      "+ Supabase: LeadDesk",
      "- Not shown: Kotlin",
    ]);
    expect(fit.proofIds).toEqual(["project:proj-1"]);
  });

  it("does not count a match without real proof", () => {
    const raw: RawFit = {
      requirements: [
        req("Flutter", true, "strong", ["P1"]),
        req("Supabase", true, "strong", ["P9"]),
      ],
      red_flags: [],
    };
    const fit = computeFit(raw, input, ids);
    expect(fit.reasons).toContain("- Missing: Supabase");
    expect(fit.score).toBeLessThanOrEqual(60);
    expect(fit.verdict).toBe("maybe");
  });

  it("keeps only red flags quoted from the post, and they lower the score", () => {
    const raw: RawFit = {
      requirements: [req("Flutter", true, "strong", ["F1"])],
      red_flags: [
        { kind: "unpaid_work", quote: "small unpaid test project" },
        { kind: "scam_signs", quote: "send us your bank details" },
      ],
    };
    const fit = computeFit(raw, input, ids);
    expect(fit.redFlags).toEqual(['Unpaid work asked for: "small unpaid test project"']);
    expect(fit.score).toBe(90);
  });

  it("skips scams and passed deadlines whatever the score", () => {
    const scam = computeFit(
      {
        requirements: [req("Flutter", true, "strong", ["F1"])],
        red_flags: [{ kind: "scam_signs", quote: "unpaid test" }],
      },
      input,
      ids,
    );
    expect(scam.verdict).toBe("skip");
    const late = computeFit(
      { requirements: [req("Flutter", true, "strong", ["F1"])], red_flags: [] },
      { ...input, job: { ...job, deadline: f("2026-12-01") } },
      ids,
    );
    expect(late.verdict).toBe("skip");
    expect(late.redFlags[0]).toContain("has passed");
    // Found by the v1 evals: the model copies the post's wording for dates.
    const written = computeFit(
      { requirements: [req("Flutter", true, "strong", ["F1"])], red_flags: [] },
      { ...input, job: { ...job, deadline: f("November 30, 2026") } },
      ids,
    );
    expect(written.verdict).toBe("skip");
  });

  it("gives a middle score when the post lists nothing", () => {
    const fit = computeFit({ requirements: [], red_flags: [] }, input, ids);
    expect(fit).toMatchObject({ score: 50, verdict: "maybe" });
  });
});

describe("scoreFit", () => {
  it("asks the model and computes the result", async () => {
    const provider = {
      generateStructured: () =>
        Promise.resolve({
          data: { requirements: [req("Flutter", true, "strong", ["P1"])], red_flags: [] },
          model: "m",
          usage: { inputTokens: 1, outputTokens: 1, costUsd: 0 },
          latencyMs: 1,
        }),
    } as unknown as AiProvider;
    const { result } = await scoreFit(provider, "m", input);
    expect(result).toMatchObject({ score: 100, verdict: "apply" });
  });
});
