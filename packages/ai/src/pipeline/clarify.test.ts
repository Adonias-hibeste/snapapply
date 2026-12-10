import { describe, expect, it } from "vitest";
import { applyAnswer, questionsFor, type Question } from "./clarify.js";
import { testJob } from "@applyvue/core/pipeline/testJob";

const missingEmail = testJob({ contact_email: { value: null, confidence: 0 } });

function first(questions: Question[]): Question {
  const question = questions[0];
  if (!question) throw new Error("expected a question");
  return question;
}

describe("questionsFor", () => {
  it("asks nothing when everything is clear", () => {
    expect(questionsFor(testJob())).toEqual([]);
  });

  it("asks for a missing email only on email applications", () => {
    expect(questionsFor(missingEmail).map((q) => q.field)).toEqual(["contact_email"]);
    expect(questionsFor({ ...missingEmail, channel: "chat" })).toEqual([]);
  });

  it("asks about doubtful codes, last one first", () => {
    const job = testJob({
      codes: [
        { value: "A0", instruction: "", confidence: 0.4 },
        { value: "B1", instruction: "", confidence: 0.4 },
      ],
    });
    expect(questionsFor(job).map((q) => (q.field === "code" ? q.index : q.field))).toEqual([1, 0]);
  });
});

describe("cut-off company names", () => {
  const cut = testJob({ company: { value: "Kopi Digi Sy...", confidence: 0.4 } });

  it("asks before the name can be used", () => {
    expect(questionsFor(cut).map((q) => q.field)).toEqual(["company"]);
  });

  it("takes the full name, a confirmation, or a skip", () => {
    const question = first(questionsFor(cut));
    const company = (answer: string) => {
      const result = applyAnswer(cut, question, answer);
      return result.ok ? result.job.company : null;
    };
    expect(company("Kopi Digi Systems")).toEqual({ value: "Kopi Digi Systems", confidence: 1 });
    expect(company("skip")).toEqual({ value: null, confidence: 0 });
    expect(company("yes")?.value).toBe("Kopi Digi Sy...");
  });
});

describe("applyAnswer", () => {
  const question = first(questionsFor(missingEmail));

  it("accepts a valid email and rejects a broken one", () => {
    expect(applyAnswer(missingEmail, question, "not an email")).toMatchObject({ ok: false });
    expect(applyAnswer(missingEmail, question, " hr@acme.example ")).toMatchObject({
      ok: true,
      job: { contact_email: { value: "hr@acme.example", confidence: 1 } },
    });
  });

  it("allows skipping without changing the original", () => {
    expect(applyAnswer(missingEmail, question, "skip")).toMatchObject({
      ok: true,
      job: { contact_email: { value: null } },
    });
    expect(missingEmail.contact_email.confidence).toBe(0);
  });

  it("confirms, replaces or removes a code", () => {
    const job = testJob({ codes: [{ value: "GBRD3445", instruction: "first", confidence: 0.5 }] });
    const code = first(questionsFor(job));
    const values = (answer: string) => {
      const result = applyAnswer(job, code, answer);
      return result.ok ? result.job.codes.map((c) => c.value) : null;
    };
    expect(values("yes")).toEqual(["GBRD3445"]);
    expect(values("GBRD344S")).toEqual(["GBRD344S"]);
    expect(values("skip")).toEqual([]);
  });
});
