import { describe, expect, it } from "vitest";
import { testJob } from "../pipeline/testJob.js";
import { renderUnderstood } from "./render.js";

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
