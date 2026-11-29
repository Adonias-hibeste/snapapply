import { describe, expect, it } from "vitest";
import { channelFromNote } from "./channel.js";
import { hasLookalikes, normalizeExtraction } from "./extract.js";
import { testJob } from "./testJob.js";

const post = "Kifiya Ledger Labs is hiring. Email talent@kifiyaledger.example with code AB12.";

describe("normalizeExtraction", () => {
  it("turns blank and filler values into null", () => {
    const job = normalizeExtraction(
      testJob({ deadline: { value: "Not specified", confidence: 0.9 }, asks: ["  ", "CV "] }),
      { text: post },
    );
    expect(job.deadline).toEqual({ value: null, confidence: 0 });
    expect(job.asks).toEqual(["CV"]);
  });

  it("distrusts values that do not appear in pasted text", () => {
    const job = normalizeExtraction(
      testJob({
        contact_email: { value: "talent@kifiyaledger.com", confidence: 1 },
        codes: [
          { value: "AB12", instruction: "subject", confidence: 1 },
          { value: "AB13", instruction: "subject", confidence: 1 },
        ],
      }),
      { text: post },
    );
    expect(job.contact_email.confidence).toBe(0.3);
    expect(job.codes.map((c) => c.confidence)).toEqual([1, 0.3]);
  });

  it("distrusts a malformed email even from a screenshot", () => {
    const job = normalizeExtraction(
      testJob({ contact_email: { value: "talent@kifiya", confidence: 1 } }),
      { images: [{ mediaType: "image/png", data: Buffer.from("x") }] },
    );
    expect(job.contact_email.confidence).toBe(0.3);
  });

  it("lets the note override the channel", () => {
    const job = normalizeExtraction(testJob({ channel: "linkedin_message" }), {
      text: post,
      note: "email",
    });
    expect(job.channel).toBe("email");
    expect(job.channel_confidence).toBe(1);
  });
});

describe("lookalike characters in screenshots", () => {
  const image = { images: [{ mediaType: "image/png" as const, data: Buffer.from("x") }] };
  const job = testJob({
    contact_email: { value: "jobs.o1@oriole-sys.example", confidence: 1 },
    codes: [
      { value: "ORL-0O1l7", instruction: "", confidence: 1 },
      { value: "GBRD3445", instruction: "", confidence: 1 },
      { value: "VIEWING", instruction: "", confidence: 1 },
    ],
  });

  it("asks for confirmation even when the model is sure", () => {
    const result = normalizeExtraction(job, image);
    expect(result.contact_email.confidence).toBe(0.5);
    expect(result.codes.map((c) => c.confidence)).toEqual([0.5, 1, 1]);
  });

  it("leaves ordinary addresses alone", () => {
    expect(hasLookalikes("talent@kifiyaledger.example")).toBe(false);
    expect(hasLookalikes("adonias1@example.com")).toBe(false);
  });
});

describe("channelFromNote", () => {
  it.each([
    ["email", "email"],
    ["connection note", "linkedin_note"],
    ["linkedin", "linkedin_message"],
    ["send it as a whatsapp message please, keep it short", "chat"],
    ["short", null],
    ["they're a fintech that does email marketing, mention payments", null],
    [undefined, null],
  ])("reads %s", (note, expected) => {
    expect(channelFromNote(note)).toBe(expected);
  });
});
