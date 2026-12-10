import { describe, expect, it } from "vitest";
import { testJob } from "@applyvue/core/pipeline/testJob";
import type { StoredDraft } from "@applyvue/core/repository";
import { renderDraft, type DraftView } from "./draftMessage.js";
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
      fit_score: null,
      fit_reasons: [],
    },
  };

  it("sends the draft alone, then the notes", () => {
    const [message, notes, ...rest] = renderDraft(
      draft,
      view({ checklist: ["Attach your CV"], unresolved: ["Check one claim"] }),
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
    expect(renderDraft(noGaps, view())).toHaveLength(1);
  });

  it("puts the role, fit score and reasons on top and the quality report in the notes", () => {
    const scored = {
      ...draft,
      content: {
        ...draft.content,
        fit_score: 78,
        fit_reasons: ["+ Flutter apps", "- No Firebase"],
      },
    };
    const [message, notes] = renderDraft(
      scored,
      view({
        quality: [
          { name: "Truth check", state: "passed" },
          { name: "Length", state: "fixed" },
        ],
      }),
    );
    expect(message).toMatch(
      /^<b>Backend Engineer · Kifiya Ledger Labs<\/b>\nRecruiter chat message · Fit 78\/100\n\+ Flutter apps\n- No Firebase/,
    );
    expect(notes).toContain("✓ Truth check\n✓ Length, fixed");
  });

  it("names the person for a general message and shows no fit score", () => {
    const general = { ...draft, kind: "general" as const };
    const job = testJob({
      input_kind: "general",
      role: { value: null, confidence: 0 },
      company: { value: null, confidence: 0 },
      contact_name: { value: "Sam Okello", confidence: 1 },
    });
    expect(renderDraft(general, view({ job }))[0]).toMatch(
      /^<b>Message for Sam Okello<\/b>\n\n<pre>/,
    );
  });
});

function view(extra: Partial<DraftView> = {}): DraftView {
  return {
    job: testJob(),
    checklist: [],
    unresolved: [],
    quality: [],
    connectionNoteLimit: 200,
    ...extra,
  };
}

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
