import pino from "pino";
import { describe, expect, it, vi } from "vitest";
import type { AiProvider } from "@applyvue/ai/provider";
import type { JobExtraction } from "@applyvue/core/pipeline/schema";
import type { Db } from "../followups.js";
import { CaptureError, captureInput, readCapture, withLink } from "./read.js";

const f = (value: string | null) => ({ value, confidence: 0.9 });
const extraction: JobExtraction = {
  input_kind: "job_post",
  message_text: null,
  context: null,
  role: f("Flutter developer"),
  company: f("Acme"),
  contact_name: f(null),
  contact_email: f(null),
  contact_phone: f(null),
  source_url: f(null),
  deadline: f(null),
  channel: "email",
  channel_confidence: 0.7,
  requirements: ["Flutter"],
  asks: [],
  codes: [],
  budget_text: null,
  first_line_instruction: null,
  screening_questions: [],
  form_fields: [],
  language: "en",
  unreadable: [],
};
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const POST = "Acme is hiring a Flutter developer to build our booking app. Remote, full time.";

/** A database that answers the reader's queries in order and records what it was asked. */
function fakeDb(inputs: object[], claimed = true) {
  const calls: { sql: string; params: unknown[] }[] = [];
  const db: Db = {
    query: <T>(sql: string, params: unknown[] = []) => {
      calls.push({ sql, params });
      if (sql.includes("capture_status = 'reading'"))
        return Promise.resolve((claimed ? [{ id: "j1", workspace_id: "w1" }] : []) as T[]);
      if (sql.includes("from public.job_inputs")) return Promise.resolve(inputs as T[]);
      return Promise.resolve([] as T[]);
    },
    transaction: (run) => run(db),
  };
  return { db, calls };
}

function provider(data: JobExtraction = extraction) {
  const generateStructured = vi.fn(() =>
    Promise.resolve({
      data,
      model: "fake",
      usage: { inputTokens: 10, outputTokens: 5, costUsd: 0.001 },
      latencyMs: 12,
    }),
  );
  return { provider: { generateStructured } as unknown as AiProvider, generateStructured };
}

const options = (p: AiProvider, files: Record<string, Uint8Array> = {}) => ({
  provider: p,
  model: "fake",
  downloadFile: (path: string) => Promise.resolve(files[path] ?? new Uint8Array()),
  logger: pino({ level: "silent" }),
});

describe("captureInput", () => {
  it("joins pasted text and checks screenshots by their bytes", async () => {
    const input = await captureInput(
      [
        { kind: "text", text: POST, url: null, storage_path: null },
        { kind: "image", text: null, url: null, storage_path: "w1/a/1.png" },
      ],
      () => Promise.resolve(PNG),
    );
    expect(input.text).toBe(POST);
    expect(input.images.map((i) => i.mediaType)).toEqual(["image/png"]);
  });

  it("refuses a file that is not an image, and too little text", async () => {
    await expect(
      captureInput([{ kind: "image", text: null, url: null, storage_path: "w1/a/1.png" }], () =>
        Promise.resolve(new TextEncoder().encode("<svg></svg>")),
      ),
    ).rejects.toBeInstanceOf(CaptureError);
    await expect(
      captureInput([{ kind: "text", text: "hi", url: null, storage_path: null }], () =>
        Promise.resolve(PNG),
      ),
    ).rejects.toThrow("not enough");
  });

  it("explains links it cannot open", async () => {
    await expect(
      captureInput(
        [{ kind: "url", text: null, url: "http://127.0.0.1/job", storage_path: null }],
        () => Promise.resolve(PNG),
      ),
    ).rejects.toThrow("paste the post's text");
  });
});

describe("withLink", () => {
  it("keeps the link the user gave when the post shows none", () => {
    expect(withLink(extraction, "https://jobs.example/1").source_url.value).toBe(
      "https://jobs.example/1",
    );
    const shown = { ...extraction, source_url: f("https://acme.example/apply") };
    expect(withLink(shown, "https://jobs.example/1").source_url.value).toBe(
      "https://acme.example/apply",
    );
  });
});

describe("readCapture", () => {
  it("writes the extraction and marks the capture read", async () => {
    const { db, calls } = fakeDb([{ kind: "text", text: POST, url: null, storage_path: null }]);
    const { provider: p, generateStructured } = provider();
    await readCapture(db, "j1", options(p));
    expect(generateStructured).toHaveBeenCalledTimes(1);
    const done = calls.find((c) => c.sql.includes("capture_status = 'done'"));
    expect(done?.params.slice(0, 3)).toEqual(["j1", "Flutter developer", "Acme"]);
    expect(JSON.parse(done?.params[6] as string)).toMatchObject({ kind: "application" });
    expect(calls.some((c) => c.sql.includes("insert into public.ai_runs"))).toBe(true);
  });

  it("does nothing when another worker already took it", async () => {
    const { db, calls } = fakeDb([], false);
    const { provider: p, generateStructured } = provider();
    await readCapture(db, "j1", options(p));
    expect(generateStructured).not.toHaveBeenCalled();
    expect(calls).toHaveLength(1);
  });

  it("saves a plain message when reading fails", async () => {
    const { db, calls } = fakeDb([{ kind: "text", text: "hi", url: null, storage_path: null }]);
    await readCapture(db, "j1", options(provider().provider));
    const failed = calls.find((c) => c.sql.includes("capture_status = 'failed'"));
    expect(failed?.params[1]).toContain("not enough");
  });
});

describe("standInProvider", () => {
  it("reads obvious fields and marks them unsure", async () => {
    const { standInProvider } = await import("./standIn.js");
    const { extractJob } = await import("@applyvue/ai/pipeline/extract");
    const post =
      "Flutter developer\nAcme is hiring.\n- Flutter\n- Supabase\nEmail jobs@acme.example\nCan you start in May?";
    const { data } = await extractJob(standInProvider, "stand-in", { text: post });
    expect(data.role.value).toBe("Flutter developer");
    expect(data.company.value).toBe("Acme");
    expect(data.contact_email.value).toBe("jobs@acme.example");
    expect(data.requirements).toEqual(["Flutter", "Supabase"]);
    expect(data.screening_questions).toEqual(["Can you start in May?"]);
    expect(data.role.confidence).toBeLessThan(0.6);
  });
});
