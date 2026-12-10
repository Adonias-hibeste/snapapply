import { describe, expect, it, vi } from "vitest";
import { AiError, type AiProvider, type StructuredRequest } from "../provider.js";
import { parseBanned } from "@applyvue/core/profile/banned";
import { parseProfile } from "@applyvue/core/profile/facts";
import { parseStyle } from "@applyvue/core/profile/style";
import type { LoadedProfile } from "@applyvue/core/profile/store";
import { buildChecklist } from "@applyvue/core/pipeline/checklist";
import { generateDraft, MAX_FIX_ROUNDS, questionsToAnswer } from "./draft.js";
import { testJob } from "@applyvue/core/pipeline/testJob";

export const loaded: LoadedProfile = {
  profile: parseProfile(
    "## Skills\n- RAG\n## Links\n- GitHub: https://github.com/someone\n## Private\n- Phone: +251 900 000 000\n",
  ),
  proofs: [{ id: "lead", project: "LeadDesk", tags: [], built: "WhatsApp sales agent" }],
  banned: parseBanned("## Phrases\n- leverage\n"),
  style: parseStyle("## My rules\n- short\n## Samples\n"),
};

const usage = { inputTokens: 1, outputTokens: 1, costUsd: 0.001 };
const clean = { unsupported: [], language_errors: [], instruction_missed: [] };

function provider(bodies: string[], reviews: object[] = []) {
  let drafts = 0;
  let checks = 0;
  const generate = vi.fn((request: StructuredRequest<unknown>) => {
    const data =
      request.schemaName === "draft"
        ? {
            plan: { proof_ids: [], must_include: [], tone: "plain" },
            subject: "ignored for chat",
            body: bodies[Math.min(drafts++, bodies.length - 1)],
            form_answers: [],
            claims: [{ text: "rag", fact_ids: ["skills.rag"] }],
            gaps: [],
            fit_score: 70,
            fit_reasons: ["+ RAG"],
          }
        : (reviews[checks++] ?? clean);
    return Promise.resolve({ data, usage, model: "m", latencyMs: 1 });
  });
  return { generate, ai: { generateStructured: generate } as unknown as AiProvider };
}

const run = (ai: AiProvider) =>
  generateDraft(
    { provider: ai, draftModel: "d", checkModel: "c", connectionNoteLimit: 200 },
    { job: testJob(), kind: "application", channel: "chat", profile: loaded },
  );

describe("generateDraft", () => {
  it("returns a clean draft without extra rounds", async () => {
    const { ai, generate } = provider(["Hello, I have built RAG systems and I can help."]);
    const result = await run(ai);
    expect(result.rounds).toBe(0);
    expect(result.unresolved).toEqual([]);
    expect(result.content.body).toBe("Hello, I have built RAG systems and I can help.");
    expect(result.content.subject).toBeNull();
    expect(generate).toHaveBeenCalledTimes(2);
    expect(result.usage.costUsd).toBeCloseTo(0.002);
    const review = generate.mock.calls.find(([r]) => r.schemaName === "review")?.[0];
    expect(review?.text).toContain("Backend Engineer");
  });

  it("sends failures back and keeps the fixed draft", async () => {
    const { ai, generate } = provider(["I built it — fast", "I have built it"]);
    const result = await run(ai);
    expect(result.rounds).toBe(1);
    expect(result.unresolved).toEqual([]);
    const second = generate.mock.calls[1]?.[0];
    expect(second?.text).toContain("dash");
  });

  it("treats a truth review finding as a failure", async () => {
    const { ai } = provider(
      ["i led a team", "i have built it"],
      [{ ...clean, unsupported: ["led a team"] }],
    );
    expect((await run(ai)).rounds).toBe(1);
  });

  it("gives up after two fix rounds and reports what is left", async () => {
    const { ai, generate } = provider(["I built it — fast"]);
    const result = await run(ai);
    expect(result.rounds).toBe(MAX_FIX_ROUNDS);
    expect(result.unresolved[0]).toContain("dash");
    expect(generate).toHaveBeenCalledTimes(4);
  });

  it("keeps the draft and warns when the truth check fails", async () => {
    const { ai, generate } = provider(["i have built it"]);
    const draftCall = generate.getMockImplementation();
    generate.mockImplementation((request) =>
      request.schemaName === "review"
        ? Promise.reject(new AiError("truncated", "cut off"))
        : (draftCall?.(request) ?? Promise.reject(new Error("no draft"))),
    );
    const result = await run(ai);
    expect(result.content.body).toBe("I have built it");
    expect(result.unresolved).toEqual([expect.stringContaining("did not run")]);
  });

  it("never puts private values in the prompt", async () => {
    const { ai, generate } = provider(["hello there"]);
    await run(ai);
    expect(JSON.stringify(generate.mock.calls)).not.toContain("900 000 000");
  });
});

describe("questionsToAnswer", () => {
  it("adds question-like form fields on forms only", () => {
    const job = testJob({
      form_fields: ["Full name *", "Why us? *"],
      screening_questions: ["Why us?"],
    });
    expect(questionsToAnswer(job, "form")).toEqual(["Why us?"]);
    expect(questionsToAnswer(testJob({ form_fields: ["Why us? *"] }), "email")).toEqual([]);
  });
});

describe("checklist contact details", () => {
  it("shows the poster's number and skips instructions that are not attachments", () => {
    const job = testJob({
      channel: "chat",
      contact_name: { value: "Rowan", confidence: 1 },
      contact_phone: { value: "011-555 0142", confidence: 1 },
      asks: ["WhatsApp me directly", "CV"],
    });
    expect(buildChecklist(job, "chat", "application", loaded)).toEqual([
      "Contact Rowan: 011-555 0142",
      "Attach your CV",
    ]);
  });
});

describe("buildChecklist", () => {
  it("maps what they ask for to real links and flags the missing ones", () => {
    const job = testJob({ asks: ["CV", "GitHub link", "a demo", "salary expectation"] });
    expect(buildChecklist(job, "email", "application", loaded)).toEqual([
      "Send to talent@kifiyaledger.example",
      "Attach your CV",
      "GitHub: https://github.com/someone",
      expect.stringContaining("no demo link"),
      "They also ask for: salary expectation",
    ]);
  });
});
