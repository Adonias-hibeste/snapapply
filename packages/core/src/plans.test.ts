import { describe, expect, it } from "vitest";
import { blockMessage, parseUsage, planBlock, resetDay, usedOf } from "./plans.js";

const row = (used: number, limit: number | null) => ({ used, limit });
const limits = { draft: 10, ai_edit: 30, job_read: 15, deal_share: 1 };

describe("plans", () => {
  it("reads the limit from a database error", () => {
    expect(planBlock({ code: "AV429", message: "plan limit: draft" })).toBe("draft");
    expect(planBlock({ code: "AV429", message: "plan limit: esign" })).toBe("esign");
    expect(planBlock({ code: "AV429", message: "plan limit: nonsense" })).toBeNull();
    expect(planBlock({ code: "23505", message: "plan limit: draft" })).toBeNull();
    expect(planBlock(null)).toBeNull();
  });

  it("says when the counters start again, in UTC", () => {
    expect(resetDay(new Date("2026-12-31T23:30:00Z"))).toBe("1 January");
    expect(resetDay(new Date("2027-02-10T00:00:00Z"))).toBe("1 March");
  });

  it("words a block for Free and Pro", () => {
    const now = new Date("2026-12-12T00:00:00Z");
    expect(blockMessage("draft", "free", now)).toBe(
      "You've used this month's AI drafts. They start again on 1 January. Pro has much more.",
    );
    expect(blockMessage("job_read", "pro", now)).toBe(
      "You've used this month's job reads. They start again on 1 January.",
    );
    expect(blockMessage("esign")).toContain("part of Pro");
  });

  it("parses usage and shows unlimited", () => {
    const u = parseUsage({
      plan: "free",
      resets_at: "2027-01-01T00:00:00+00:00",
      esign: false,
      metrics: {
        draft: row(3, 10),
        ai_edit: row(0, 30),
        job_read: row(1, 15),
        deal_share: row(0, 1),
      },
      plans: { free: limits, pro: { draft: 300, ai_edit: 1000, job_read: 300, deal_share: null } },
    });
    expect(u?.metrics.draft.used).toBe(3);
    expect(parseUsage({ plan: "gold" })).toBeNull();
    expect(usedOf(3, 10)).toBe("3 of 10");
    expect(usedOf(3, null)).toBe("3, no limit");
  });
});
