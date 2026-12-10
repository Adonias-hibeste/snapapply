import pino from "pino";
import { describe, expect, it } from "vitest";
import { buildFitText, computeFit } from "@applyvue/ai/pipeline/fit";
import type { JobExtraction } from "@applyvue/core/pipeline/schema";
import { standInFit } from "../capture/standIn.js";
import type { Db } from "../followups.js";
import { EMPTY_LIBRARY, localDay, scoreJob } from "./score.js";
import { standInProvider } from "../capture/standIn.js";

const f = (value: string | null) => ({ value, confidence: 0.9 });
const job: JobExtraction = {
  input_kind: "job_post",
  message_text: "Flutter developer wanted",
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
  requirements: ["Flutter", "Kotlin is a plus"],
  asks: [],
  codes: [],
  budget_text: null,
  first_line_instruction: null,
  screening_questions: [],
  form_fields: [],
  language: "en",
  unreadable: [],
};
const facts = [{ id: "fact-1", section: "skills", label: "", value: "Flutter" }];

function fakeDb(rows: { facts: object[]; projects: object[] }, extraction: object = { job }) {
  const calls: { sql: string; params: unknown[] }[] = [];
  const db: Db = {
    query: <T>(sql: string, params: unknown[] = []) => {
      calls.push({ sql, params });
      if (sql.includes("fit_status = 'scoring'"))
        return Promise.resolve([
          { id: "j1", workspace_id: "w1", extraction, timezone: "Africa/Addis_Ababa" },
        ] as T[]);
      if (sql.includes("from public.profile_facts")) return Promise.resolve(rows.facts as T[]);
      if (sql.includes("match_projects")) return Promise.resolve(rows.projects as T[]);
      if (sql.includes("from public.job_inputs"))
        return Promise.resolve([{ text: "Flutter app. Unpaid test project first." }] as T[]);
      return Promise.resolve([] as T[]);
    },
    transaction: (run) => run(db),
  };
  return { db, calls };
}
const options = { provider: standInProvider, model: "stand-in", logger: pino({ level: "silent" }) };

describe("standInFit", () => {
  it("matches listed requirements to library lines by their words", () => {
    const { text, ids } = buildFitText({ job, facts, projects: [], today: "2026-12-10" });
    const raw = standInFit(text);
    expect(raw.requirements).toMatchObject([
      { requirement: "Flutter", must_have: true, match: "strong", proof_ids: ["F1"] },
      { requirement: "Kotlin is a plus", must_have: false, match: "none" },
    ]);
    expect(computeFit(raw, { job, facts, projects: [], today: "2026-12-10" }, ids).score).toBe(67);
  });
});

describe("localDay", () => {
  it("uses the user's timezone and falls back to UTC", () => {
    const late = new Date("2026-12-10T22:30:00Z");
    expect(localDay(late, "Africa/Addis_Ababa")).toBe("2026-12-11");
    expect(localDay(late, "Not/AZone")).toBe("2026-12-10");
  });
});

describe("scoreJob", () => {
  it("saves a fit check and marks the job scored", async () => {
    const { db, calls } = fakeDb({ facts, projects: [] });
    await scoreJob(db, "j1", options);
    const check = calls.find((c) => c.sql.includes("insert into public.fit_checks"));
    expect(check?.params.slice(1, 4)).toEqual(["j1", 67, "maybe"]);
    expect(JSON.parse(check?.params[4] as string)).toEqual([
      "+ Flutter: Flutter",
      "- Not shown: Kotlin is a plus",
    ]);
    expect(calls.some((c) => c.sql.includes("fit_status = 'done'"))).toBe(true);
  });

  it("shows the model the post as the user pasted it", async () => {
    const seen: string[] = [];
    const provider = {
      generateStructured: (req: { text: string }) => {
        seen.push(req.text);
        return standInProvider.generateStructured(req as never);
      },
    } as unknown as typeof standInProvider;
    const { db } = fakeDb({ facts, projects: [] });
    await scoreJob(db, "j1", { ...options, provider });
    expect(seen[0]).toContain("Unpaid test project first.");
  });

  it("asks the database for the projects that match the job", async () => {
    const { db, calls } = fakeDb({ facts, projects: [] });
    await scoreJob(db, "j1", options);
    const match = calls.find((c) => c.sql.includes("match_projects"));
    expect(match?.params).toEqual(["w1", ["flutter", "kotlin"], 8]);
  });

  it("asks for a library first when there is nothing to compare", async () => {
    const { db, calls } = fakeDb({ facts: [], projects: [] });
    await scoreJob(db, "j1", options);
    expect(calls.find((c) => c.sql.includes("'failed'"))?.params[1]).toBe(EMPTY_LIBRARY);
  });

  it("leaves messages unscored", async () => {
    const { db, calls } = fakeDb(
      { facts, projects: [] },
      { job: { ...job, input_kind: "general" } },
    );
    await scoreJob(db, "j1", options);
    expect(calls.some((c) => c.sql.includes("set fit_status = null"))).toBe(true);
    expect(calls.some((c) => c.sql.includes("fit_checks"))).toBe(false);
  });
});
