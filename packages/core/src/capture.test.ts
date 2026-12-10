import { describe, expect, it } from "vitest";
import { applyEdits, editsFrom, reviewedColumns, storedExtraction } from "./capture.js";
import type { JobExtraction } from "./pipeline/schema.js";

const f = (value: string | null, confidence = 0.5) => ({ value, confidence });
const job: JobExtraction = {
  input_kind: "job_post",
  message_text: "Acme is hiring",
  context: null,
  role: f("Flutter dev"),
  company: f("Acme", 0.95),
  contact_name: f(null),
  contact_email: f(null),
  contact_phone: f(null),
  source_url: f(null),
  deadline: f(null),
  channel: "email",
  channel_confidence: 0.4,
  requirements: ["Flutter"],
  asks: ["Send a portfolio"],
  codes: [{ value: "BLUE", instruction: "Start with it", confidence: 1 }],
  budget_text: null,
  first_line_instruction: null,
  screening_questions: [],
  form_fields: [],
  language: "en",
  unreadable: [],
};

describe("capture review", () => {
  it("starts from what was read", () => {
    expect(editsFrom(job)).toMatchObject({
      kind: "application",
      role: "Flutter dev",
      company: "Acme",
    });
  });

  it("marks changed fields as certain and keeps the rest", () => {
    const edited = applyEdits(job, {
      ...editsFrom(job),
      role: "Senior Flutter developer",
      deadline: "2026-12-31",
      channel: "upwork",
    });
    expect(edited.role).toEqual({ value: "Senior Flutter developer", confidence: 1 });
    expect(edited.company).toEqual(job.company);
    expect(edited.channel_confidence).toBe(1);
    expect(edited.codes).toEqual(job.codes);
    expect(edited.asks).toEqual(job.asks);
  });

  it("turns a post into a message and back", () => {
    const message = applyEdits(job, { ...editsFrom(job), kind: "message" });
    expect(message.input_kind).toBe("general");
    expect(applyEdits(message, { ...editsFrom(message), kind: "application" }).input_kind).toBe(
      "job_post",
    );
  });

  it("writes the columns the web and the bot both read", () => {
    const cols = reviewedColumns(job, { ...editsFrom(job), deadline: "2026-12-31", link: "" });
    expect(cols.title).toBe("Flutter dev");
    expect(cols.deadline).toBe("2026-12-31");
    expect(cols.extraction.link).toBeNull();
    expect(storedExtraction(cols.extraction)?.role.value).toBe("Flutter dev");
    expect("source" in cols).toBe(false);
  });

  it("stores the budget the user checked, as amounts in cents", () => {
    const cols = reviewedColumns(job, { ...editsFrom(job), budget: "$30-45/hr" });
    expect(cols.extraction.job.budget_text).toBe("$30-45/hr");
    expect([
      cols.budget_type,
      cols.budget_min_minor,
      cols.budget_max_minor,
      cols.budget_currency,
    ]).toEqual(["hourly", 3000, 4500, "USD"]);
    const none = reviewedColumns(job, { ...editsFrom(job), budget: " " });
    expect(none.budget_type).toBeNull();
  });

  it("reads no extraction from a job that was never read", () => {
    expect(storedExtraction({})).toBeNull();
    expect(storedExtraction(null)).toBeNull();
  });
});
