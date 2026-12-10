import { describe, expect, it } from "vitest";
import type { AppSummary } from "../data/applications";
import { NO_FILTERS, applyFilters, readFilters, writeFilters } from "./filters";

const app = (over: Partial<AppSummary>): AppSummary => ({
  id: "x",
  stage: "sent",
  lostReason: null,
  kind: "application",
  title: "Flutter developer",
  subtitle: "Acme · Upwork",
  contact: null,
  channel: "upwork",
  versions: 1,
  fitScore: null,
  preview: null,
  createdAt: "2026-12-01T00:00:00Z",
  sentAt: null,
  nextFollowup: null,
  ...over,
});
const now = new Date("2026-12-10T12:00:00Z");

describe("tracker filters", () => {
  it("round-trips through the address bar, dropping empty ones", () => {
    const f = { q: " flutter ", platform: "email", fit: "70" as const, due: true };
    const params = writeFilters(new URLSearchParams("open=abc"), f);
    expect(params.toString()).toBe("open=abc&q=flutter&platform=email&fit=70&due=1");
    expect(readFilters(params)).toEqual({ ...f, q: "flutter" });
    expect(writeFilters(params, NO_FILTERS).toString()).toBe("open=abc");
    expect(readFilters(new URLSearchParams("fit=99"))).toEqual(NO_FILTERS);
  });

  it("filters by platform, fit and text together", () => {
    const apps = [
      app({ id: "a", channel: "email", fitScore: 80 }),
      app({ id: "b", channel: "email", fitScore: 55 }),
      app({ id: "c", channel: "upwork", fitScore: 90, title: "React Native" }),
      app({ id: "d", channel: "email", fitScore: null }),
    ];
    const ids = (f: Partial<typeof NO_FILTERS>) =>
      applyFilters(apps, { ...NO_FILTERS, ...f }, now).map((a) => a.id);
    expect(ids({ platform: "email", fit: "70" })).toEqual(["a"]);
    expect(ids({ fit: "50" })).toEqual(["a", "b", "c"]);
    expect(ids({ fit: "none" })).toEqual(["d"]);
    expect(ids({ q: "react" })).toEqual(["c"]);
  });

  it("finds follow-ups that are due on applications still waiting", () => {
    const due = { id: "f", sequence: 1, dueAt: "2026-12-09T00:00:00Z" };
    const later = { id: "g", sequence: 1, dueAt: "2026-12-20T00:00:00Z" };
    const apps = [
      app({ id: "a", nextFollowup: due }),
      app({ id: "b", nextFollowup: later }),
      app({ id: "c", nextFollowup: due, stage: "replied" }),
      app({ id: "d", nextFollowup: due, stage: "viewed" }),
    ];
    expect(applyFilters(apps, { ...NO_FILTERS, due: true }, now).map((a) => a.id)).toEqual([
      "a",
      "d",
    ]);
  });
});
