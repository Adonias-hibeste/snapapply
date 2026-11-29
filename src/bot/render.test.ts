import { describe, expect, it } from "vitest";
import { testJob } from "../pipeline/testJob.js";
import type { StoredDraft } from "../db/repository.js";
import { renderDraft } from "./draftMessage.js";
import { renderUnderstood } from "./render.js";

describe("renderDraft", () => {
  const draft: StoredDraft = {
    kind: "application",
    channel: "chat",
    opening: "hi",
    content: {
      plan: { proof_ids: [], must_include: [], tone: "plain" },
      subject: null,
      body: "Hi Rowan,\n\nShort message.",
      form_answers: [],
      claims: [],
      gaps: ["No Rust experience"],
    },
  };

  it("sends the draft alone, then the notes", () => {
    const [message, notes, ...rest] = renderDraft(
      draft,
      ["Attach your CV"],
      ["Check one claim"],
      200,
    );
    expect(rest).toEqual([]);
    expect(message).toContain("<pre>Hi Rowan,\n\nShort message.</pre>");
    expect(message).not.toContain("Attach your CV");
    expect(notes).toContain("Before you send");
    expect(notes).toContain("No Rust experience");
    expect(notes).toContain("Still needs you");
  });

  it("sends only the draft when there are no notes", () => {
    const noGaps = { ...draft, content: { ...draft.content, gaps: [] } };
    expect(renderDraft(noGaps, [], [], 200)).toHaveLength(1);
  });
});

describe("renderUnderstood", () => {
  it("escapes HTML from the post and shows codes in monospace", () => {
    const html = renderUnderstood(
      testJob({
        company: { value: "<b>R&D</b>", confidence: 1 },
        codes: [{ value: "GBRD3445", instruction: "start with it", confidence: 1 }],
      }),
    );
    expect(html).toContain("Company: &lt;b&gt;R&amp;D&lt;/b&gt;");
    expect(html).toContain("<code>GBRD3445</code> start with it");
    expect(html).toContain("Contact: <i>not shown</i>");
  });

  it("shows the contact number in monospace", () => {
    const html = renderUnderstood(
      testJob({ contact_phone: { value: "011-555 0142", confidence: 1 } }),
    );
    expect(html).toContain("Phone: <code>011-555 0142</code>");
  });

  it("stays within Telegram's message limit", () => {
    const html = renderUnderstood(
      testJob({
        requirements: Array.from({ length: 50 }, () => "x".repeat(500)),
        asks: Array.from({ length: 50 }, () => "y".repeat(500)),
        screening_questions: Array.from({ length: 50 }, () => "z".repeat(500)),
      }),
    );
    expect(html.length).toBeLessThanOrEqual(4096);
  });
});
