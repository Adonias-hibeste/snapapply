import { describe, expect, it } from "vitest";
import {
  MIN_SAMPLE,
  budgetBand,
  insights,
  jobType,
  lengthBand,
  type InsightRow,
} from "./insights.js";

const row = (over: Partial<InsightRow> = {}): InsightRow => ({
  sentAt: "2026-12-01T00:00:00Z",
  reached: ["sent"],
  repliedAt: null,
  title: "Flutter developer",
  channel: "upwork",
  budget: { type: null, min: null, max: null, currency: null },
  words: 120,
  ...over,
});
const replied = (days: number, over: Partial<InsightRow> = {}) =>
  row({
    reached: ["sent", "replied"],
    repliedAt: new Date(Date.parse("2026-12-01T00:00:00Z") + days * 86_400_000).toISOString(),
    ...over,
  });
const many = (count: number, make: () => InsightRow) => Array.from({ length: count }, make);

describe("bands", () => {
  it("names job types from titles", () => {
    expect(jobType("Senior Flutter engineer")).toBe("Mobile");
    expect(jobType("Full-stack Next.js dev")).toBe("Full stack");
    expect(jobType("Backend for a booking app")).toBe("Backend");
    expect(jobType("Landing page in React")).toBe("Web");
    expect(jobType("App store screenshots")).toBe("Design");
    expect(jobType(null)).toBe("Other");
  });
  it("puts budgets and lengths in bands", () => {
    expect(budgetBand({ type: "hourly", min: 30, max: 45, currency: "USD" })).toBe("$25–50/h");
    expect(budgetBand({ type: "fixed", min: null, max: 1500, currency: null })).toBe("$500–2,000");
    expect(budgetBand({ type: "fixed", min: 100, max: 200, currency: "EUR" })).toBe(
      "Other currency",
    );
    expect(budgetBand({ type: null, min: null, max: null, currency: null })).toBe("No budget");
    expect(lengthBand(79)).toBe("Under 80 words");
    expect(lengthBand(250)).toBe("250+ words");
    expect(lengthBand(null)).toBe("Unknown");
  });
});

describe("insights", () => {
  it("counts rates from history, so a reply that later lost still counts", () => {
    const rows = [
      row({ reached: ["sent", "viewed"] }),
      row({ reached: ["sent", "replied", "lost"], repliedAt: "2026-12-03T00:00:00Z" }),
      replied(1, { reached: ["sent", "replied", "interview", "won"] }),
      row(),
    ];
    const r = insights(rows);
    expect(r.sent).toBe(4);
    expect(r.viewed).toEqual({ count: 3, n: 4, value: 0.75 });
    expect(r.replied).toEqual({ count: 2, n: 4, value: 0.5 });
    expect(r.won).toEqual({ count: 1, n: 4, value: 0.25 });
    expect(r.daysToReply).toEqual({ median: 1.5, n: 2 });
  });

  it("gives no tip below ten sent on either side", () => {
    const rows = [
      ...many(MIN_SAMPLE - 1, () => replied(2, { channel: "email" })),
      ...many(20, () => row({ channel: "upwork" })),
    ];
    expect(insights(rows).tips).toEqual([]);
  });

  it("gives a tip with its sample sizes once both sides have ten", () => {
    const rows = [
      ...many(6, () => replied(2, { channel: "email" })),
      ...many(4, () => row({ channel: "email" })),
      ...many(2, () => replied(2, { channel: "upwork" })),
      ...many(10, () => row({ channel: "upwork" })),
    ];
    const tip = insights(rows, (c) => (c === "email" ? "Email" : "Upwork")).tips.find((t) =>
      t.text.includes("Email"),
    );
    expect(tip).toEqual({
      text: "Replies come more often on Email: 60% of 10 sent, against 17% of 12 for the rest.",
      n: { group: 10, rest: 12 },
    });
  });

  it("never makes a tip about unknown groups, and keeps bands in order", () => {
    const rows = [
      ...many(12, () => replied(1, { words: null })),
      ...many(12, () => row({ words: 300 })),
      row({ words: 50 }),
    ];
    const r = insights(rows);
    expect(r.tips.some((t) => t.text.includes("unknown"))).toBe(false);
    expect(r.breakdowns.find((b) => b.key === "length")?.groups.map((g) => g.label)).toEqual([
      "Under 80 words",
      "250+ words",
      "Unknown",
    ]);
  });
});
