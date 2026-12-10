import { describe, expect, it } from "vitest";
import { channelFromNote } from "@applyvue/core/pipeline/channel";
import { findAnnouncedCodes, hasLookalikes, normalizeExtraction } from "./extract.js";
import { testJob } from "@applyvue/core/pipeline/testJob";

const post = "Kifiya Ledger Labs is hiring. Email talent@kifiyaledger.example with code AB12.";

describe("normalizeExtraction", () => {
  it("keeps a budget only when the post itself says it", () => {
    const text = "Flutter dev needed. Rate: $30-45/hr. Email jobs@acme.example";
    const kept = normalizeExtraction(testJob({ budget_text: "$30-45/hr " }), { text });
    expect(kept.budget_text).toBe("$30-45/hr");
    const made = normalizeExtraction(testJob({ budget_text: "$40/hr" }), {
      text,
      note: "I charge $40/hr",
    });
    expect(made.budget_text).toBeNull();
  });

  it("stores a written deadline as YYYY-MM-DD", () => {
    const job = normalizeExtraction(
      testJob({ deadline: { value: "November 30, 2026", confidence: 0.9 } }),
      { text: "x" },
    );
    expect(job.deadline).toEqual({ value: "2026-11-30", confidence: 0.9 });
  });

  it("turns blank and filler values into null", () => {
    const job = normalizeExtraction(
      testJob({ deadline: { value: "Not specified", confidence: 0.9 }, asks: ["  ", "CV "] }),
      { text: post },
    );
    expect(job.deadline).toEqual({ value: null, confidence: 0 });
    expect(job.asks).toEqual(["CV"]);
  });

  it("drops values that are nowhere in pasted text", () => {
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
    // The wrong address is dropped; the only one in the post is copied instead.
    expect(job.contact_email).toEqual({ value: "talent@kifiyaledger.example", confidence: 0.9 });
    expect(job.codes.map((c) => c.value)).toEqual(["AB12"]);
  });

  it("copies the only email in the post when the model skipped it", () => {
    const one = normalizeExtraction(testJob({ contact_email: { value: null, confidence: 0 } }), {
      text: "Website Developer\nSend two links to web@tanacoffee.example.",
    });
    expect(one.contact_email).toEqual({ value: "web@tanacoffee.example", confidence: 0.9 });
    const two = normalizeExtraction(testJob({ contact_email: { value: null, confidence: 0 } }), {
      text: "Write to a@x.example or b@x.example",
    });
    expect(two.contact_email.value).toBeNull();
  });

  it("drops an invented company but keeps one that differs only in case", () => {
    const invented = normalizeExtraction(
      testJob({ company: { value: "Kopernik Solutions", confidence: 0.9 } }),
      { text: "Add Stripe subscriptions to our Next.js app" },
    );
    expect(invented.company).toEqual({ value: null, confidence: 0 });
    const cased = normalizeExtraction(
      testJob({ company: { value: "Tana coffee  roasters", confidence: 0.9 } }),
      { text: "Website Developer\nTana Coffee Roasters\n" },
    );
    expect(cased.company).toEqual({ value: "Tana coffee  roasters", confidence: 0.3 });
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

  it("never takes the owner's caption as the company", () => {
    const job = normalizeExtraction(
      testJob({ company: { value: "Write me the message", confidence: 0.9 } }),
      {
        images: [{ mediaType: "image/png", data: Buffer.from("x") }],
        note: "Write me the message",
      },
    );
    expect(job.company.value).toBeNull();
    expect(job.role.value).toBe("Backend Engineer");
  });
});

describe("names cut off in the screenshot", () => {
  it("lose their confidence so the owner is asked", () => {
    const job = normalizeExtraction(
      testJob({ company: { value: "Kopi Digi Sy...", confidence: 0.9 } }),
      { images: [{ mediaType: "image/png", data: Buffer.from("") }] },
    );
    expect(job.company.confidence).toBe(0.3);
  });
});

describe("guesses in the hard-to-read notes", () => {
  it("are removed, keeping what is actually unclear", () => {
    const job = normalizeExtraction(
      testJob({
        unreadable: [
          "company name cut off after 'Kopi Digi Sy...' (possibly 'Kopi Digi Sdn Bhd' or similar)",
          "phone number blurry — could be 011-555 0142",
          "company cut off (best reading: Kopi Digi Systems)",
        ],
      }),
      { text: "x" },
    );
    expect(job.unreadable).toEqual([
      "company name cut off after 'Kopi Digi Sy...'",
      "phone number blurry",
      "company cut off",
    ]);
  });
});

describe("contact phone", () => {
  it("is kept as read and blank values become null", () => {
    const kept = normalizeExtraction(
      testJob({ contact_phone: { value: " 011-555 0142 ", confidence: 0.9 } }),
      { text: "x" },
    );
    expect(kept.contact_phone).toEqual({ value: "011-555 0142", confidence: 0.9 });
    expect(
      normalizeExtraction(testJob({ contact_phone: { value: "none", confidence: 1 } }), {
        text: "x",
      }).contact_phone.value,
    ).toBeNull();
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

describe("findAnnouncedCodes", () => {
  it("finds codes and code words announced in the text", () => {
    const text =
      'Start with the code GBRD3445 please.\nInclude reference code ORL-0O1l7 in the subject.\nBegin with the word "VIEWING".';
    expect(findAnnouncedCodes(text).map((c) => c.value)).toEqual([
      "GBRD3445",
      "ORL-0O1l7",
      "VIEWING",
    ]);
  });

  it("ignores ordinary uses of code and word", () => {
    expect(
      findAnnouncedCodes("We do code review. Word of mouth. Clean code in TypeScript."),
    ).toEqual([]);
  });

  it("adds a code the model missed", () => {
    const job = normalizeExtraction(testJob({ codes: [] }), {
      text: "Use code AB12 at the start.",
    });
    expect(job.codes).toEqual([
      { value: "AB12", instruction: "Use code AB12 at the start.", confidence: 1 },
    ]);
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
