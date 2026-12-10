import type { JobExtraction } from "./schema.js";

const none = { value: null, confidence: 0 };
const sure = (value: string) => ({ value, confidence: 0.95 });

export function testJob(overrides: Partial<JobExtraction> = {}): JobExtraction {
  return {
    input_kind: "job_post",
    message_text: null,
    context: null,
    role: sure("Backend Engineer"),
    company: sure("Kifiya Ledger Labs"),
    contact_name: none,
    contact_email: sure("talent@kifiyaledger.example"),
    contact_phone: none,
    source_url: none,
    deadline: none,
    channel: "email",
    channel_confidence: 0.95,
    requirements: [],
    asks: [],
    codes: [],
    budget_text: null,
    first_line_instruction: null,
    screening_questions: [],
    form_fields: [],
    language: "English",
    unreadable: [],
    ...overrides,
  };
}
