import pino from "pino";
import { describe, expect, it } from "vitest";
import type { JobExtraction } from "@applyvue/core/pipeline/schema";
import { standInProvider } from "../capture/standIn.js";
import type { Db } from "../followups.js";
import { NO_FACTS, workspaceProfile, writeDraft } from "./write.js";

const f = (value: string | null) => ({ value, confidence: 1 });
const job: JobExtraction = {
  input_kind: "job_post",
  message_text: null,
  context: null,
  role: f("Flutter developer"),
  company: f("Glowly"),
  contact_name: f(null),
  contact_email: f("jobs@glowly.example"),
  contact_phone: f(null),
  source_url: f(null),
  deadline: f(null),
  channel: "email",
  channel_confidence: 0.9,
  requirements: ["Flutter", "Supabase"],
  asks: [],
  codes: [],
  budget_text: null,
  first_line_instruction: null,
  screening_questions: [],
  form_fields: [],
  language: "en",
  unreadable: [],
};

const fact = (key: string, section: string, label: string, value: string, extra = {}) => ({
  key,
  section,
  grouping: "",
  label,
  value,
  status: "ready",
  is_private: false,
  position: 0,
  ...extra,
});
const facts = [
  fact("identity.name", "identity", "Name", "Lena Okafor"),
  fact("skills.flutter", "skills", "", "Flutter"),
  fact("contact.phone", "contact", "Phone", "+251 900 000 000", { is_private: true }),
  fact("skills.rust", "skills", "", "Rust", { status: "draft" }),
];
const projects = [
  {
    key: "salonbook",
    title: "SalonBook",
    status: "ready",
    built: "A booking app for salons",
    problem: "",
    result: "",
    role: "",
    client: "",
    period: "",
    stack: ["Flutter"],
    tags: ["booking"],
    links: [{ label: "Store", url: "https://salonbook.example" }],
  },
];

function fakeDb(rows: {
  facts: object[];
  voice?: object[];
  channel?: string | null;
  kind?: string | null;
  sent?: object[];
  doc?: object[];
}) {
  const calls: { sql: string; params: unknown[] }[] = [];
  const db: Db = {
    query: <T>(sql: string, params: unknown[] = []) => {
      calls.push({ sql, params });
      const r = (v: object[]) => Promise.resolve(v as T[]);
      if (sql.includes("draft_status = 'drafting'"))
        return r([
          {
            id: "a1",
            workspace_id: "w1",
            draft_channel: rows.channel ?? null,
            draft_instruction: "Keep it short",
            draft_kind: rows.kind ?? null,
            extraction: { job },
            note: null,
          },
        ]);
      if (sql.includes("from public.profile_facts")) return r(rows.facts);
      if (sql.includes("kind in ('application', 'reply')")) return r(rows.sent ?? []);
      if (sql.includes("from public.documents")) return r(rows.doc ?? []);
      if (sql.includes("match_projects")) return r(projects);
      if (sql.includes("from public.voice_profiles")) return r(rows.voice ?? []);
      if (sql.includes("from public.workspace_settings"))
        return r([{ connection_note_limit: 200, default_tone: "neutral" }]);
      return r([]);
    },
    transaction: (run) => run(db),
  };
  return { db, calls };
}
const options = {
  provider: standInProvider,
  draftModel: "stand-in",
  checkModel: "stand-in",
  logger: pino({ level: "silent" }),
};

describe("workspaceProfile", () => {
  it("uses only the workspace's Ready, non-private facts and matched projects", async () => {
    const { db } = fakeDb({ facts });
    const profile = await workspaceProfile(db, "w1", ["flutter"]);
    expect(profile.profile.facts.map((x) => x.text)).toEqual(["Name: Lena Okafor", "Flutter"]);
    expect(profile.profile.privateValues).toEqual(["+251 900 000 000"]);
    expect(profile.proofs.map((p) => p.project)).toEqual(["SalonBook"]);
    expect(profile.banned).toContain("leverage");
    expect(profile.style).toEqual({ rules: [], samples: [], guide: "" });
  });

  it("adds the voice profile's phrases to avoid once it is built", async () => {
    const { db } = fakeDb({
      facts,
      voice: [{ profile: { avoidPhrases: ["circle back"] }, built_at: "2026-12-10" }],
    });
    const profile = await workspaceProfile(db, "w1", []);
    expect(profile.banned).toContain("circle back");
    expect(profile.style.guide).not.toBe("");
  });
});

describe("writeDraft", () => {
  it("saves a new draft version on the chosen channel and marks it done", async () => {
    const { db, calls } = fakeDb({ facts, channel: "upwork" });
    await writeDraft(db, "a1", options);
    const insert = calls.find((c) => c.sql.includes("insert into public.drafts"));
    expect(insert?.params.slice(0, 4)).toEqual(["w1", "a1", "application", "upwork"]);
    const content = JSON.parse(String(insert?.params[4])) as { body: string; label: string };
    expect(content.label).toBe("Application");
    expect(content.body).toContain("SalonBook");
    expect(content.body).toContain("Lena Okafor");
    expect(calls.some((c) => c.sql.includes("draft_status = 'done'"))).toBe(true);
    expect(calls.some((c) => c.sql.includes("insert into public.ai_runs"))).toBe(true);
  });

  it("writes a follow-up on the sent message's channel, from the edited text", async () => {
    const sent = {
      channel: "linkedin_message",
      content: { label: "Application", subject: null, body: "AI draft", answers: [], gaps: [] },
    };
    const doc = {
      subject: null,
      content: {
        type: "doc",
        content: [
          { type: "paragraph", attrs: { id: "b1" }, content: [{ type: "text", text: "As sent" }] },
        ],
      },
    };
    const { db, calls } = fakeDb({ facts, kind: "followup", sent: [sent], doc: [doc] });
    await writeDraft(db, "a1", options);
    const insert = calls.find((c) => c.sql.includes("insert into public.drafts"));
    expect(insert?.params.slice(0, 4)).toEqual(["w1", "a1", "followup", "linkedin_message"]);
    const done = calls.find((c) => c.sql.includes("draft_status = 'done'"));
    expect(done?.sql).toContain("draft_kind = null");
  });

  it("refuses a follow-up before anything was written", async () => {
    const { db, calls } = fakeDb({ facts, kind: "followup" });
    await writeDraft(db, "a1", options);
    const failed = calls.find((c) => c.sql.includes("draft_status = 'failed'"));
    expect(failed?.params[1]).toMatch(/first message/);
  });

  it("asks for Ready facts first when the library has none", async () => {
    const { db, calls } = fakeDb({ facts: [] });
    await writeDraft(db, "a1", options);
    const failed = calls.find((c) => c.sql.includes("draft_status = 'failed'"));
    expect(failed?.params).toEqual(["a1", NO_FACTS]);
    expect(calls.some((c) => c.sql.includes("insert into public.drafts"))).toBe(false);
  });
});
