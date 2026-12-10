import { describe, expect, it } from "vitest";
import { STATUSES, type StoredDraft } from "@applyvue/core/repository";
import type { JobExtraction } from "@applyvue/core/pipeline/schema";
import { draftColumns, jobColumns, recordFromRow, stageFor, statusFor } from "./applications.js";

const f = (value: string | null) => ({ value, confidence: 0.9 });
const job: JobExtraction = {
  input_kind: "job_post",
  message_text: "We need a Flutter dev",
  context: null,
  role: f("Flutter developer"),
  company: f("Acme"),
  contact_name: f("Dana"),
  contact_email: f("dana@acme.test"),
  contact_phone: f(null),
  source_url: f(null),
  deadline: f("2026-12-31"),
  channel: "email",
  channel_confidence: 0.8,
  requirements: ["Flutter"],
  asks: [],
  codes: [{ value: "BLUE", instruction: "Start with it", confidence: 1 }],
  budget_text: null,
  first_line_instruction: null,
  screening_questions: [],
  form_fields: [],
  language: "en",
  unreadable: [],
};
const draft: StoredDraft = {
  kind: "application",
  channel: "email",
  content: {
    plan: { proof_ids: ["sefere"], must_include: [], tone: "neutral" },
    subject: "Flutter developer",
    body: "Hi Dana,\n\nBLUE. I built ...",
    form_answers: [{ number: 1, question: "Why?", answer: "Because." }],
    claims: [{ text: "I built Sefere", fact_ids: ["sefere"] }],
    gaps: ["Years of Riverpod"],
    fit_score: 80,
    fit_reasons: ["+ Flutter"],
  },
  opening: "Hi Dana",
  instruction: "shorter",
  unresolved: ["Budget"],
  quality: [{ name: "Banned phrases", state: "passed" }],
};

const row = (extraction: unknown, content: unknown, kind = "application") => ({
  id: "00000000-0000-4000-8000-000000000001",
  stage: "sent" as const,
  lost_reason: null,
  sent_at: "2026-12-01T10:00:00Z",
  created_at: "2026-12-01T09:00:00Z",
  job: { title: "Flutter developer", company: "Acme", extraction },
  drafts: [
    {
      version: 1,
      kind,
      channel: "email",
      content,
      quality: [{ name: "Banned phrases", state: "passed" }],
      instruction: "shorter",
      created_at: "2026-12-01T09:01:00Z",
    },
  ],
  followups: [
    { sequence: 1, due_at: "2026-12-03T10:00:00Z", status: "cancelled", updated_at: "x" },
    { sequence: 2, due_at: "2026-12-06T10:00:00Z", status: "scheduled", updated_at: "x" },
  ],
});

describe("stages", () => {
  it("round-trips every bot status", () => {
    for (const status of STATUSES) {
      const { stage, lostReason } = stageFor(status);
      expect(statusFor(stage, lostReason)).toBe(status);
    }
    expect(statusFor("viewed", null)).toBe("sent");
  });
});

describe("v1 rows", () => {
  it("reads back the bot's job and draft unchanged", () => {
    const cols = jobColumns(job, "a note");
    const dc = draftColumns(draft);
    expect(cols.deadline).toBe("2026-12-31");
    expect(cols.extraction.kind).toBe("application");
    expect(dc.content.answers).toEqual([{ question: "Why?", answer: "Because." }]);
    const record = recordFromRow(row(cols.extraction, dc.content));
    expect(record.job).toEqual(job);
    expect(record.note).toBe("a note");
    expect(record.status).toBe("sent");
    expect(record.followupDueAt?.toISOString()).toBe("2026-12-06T10:00:00.000Z");
    const [back] = record.drafts;
    expect(back?.content).toEqual(draft.content);
    expect(back?.opening).toBe("Hi Dana");
    expect(back?.unresolved).toEqual(["Budget"]);
    expect(back?.instruction).toBe("shorter");
  });

  it("rebuilds drafts and jobs the web app wrote", () => {
    const record = recordFromRow(
      row(
        { kind: "message", contact: "Sam", requirements: [] },
        { label: "First draft", subject: null, body: "Hello", answers: [] },
        "something new",
      ),
    );
    expect(record.job.input_kind).toBe("general");
    expect(record.job.contact_name.value).toBe("Sam");
    expect(record.job.channel).toBe("email");
    expect(record.drafts[0]?.kind).toBe("general");
    expect(record.drafts[0]?.content.body).toBe("Hello");
  });

  it("drops a deadline the database would refuse", () => {
    expect(jobColumns({ ...job, deadline: f("next Friday") }).deadline).toBeNull();
  });
});
