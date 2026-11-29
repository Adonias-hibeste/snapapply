import { describe, expect, it, vi } from "vitest";
import { MemoryRepository } from "../db/memoryRepository.js";
import { testJob } from "../pipeline/testJob.js";
import { localDateAndHour, runFollowups } from "../scheduler/followups.js";
import { DAY_MS } from "./format.js";
import type { Reply } from "./intake.js";
import { Tracking } from "./tracking.js";

// 10:00 in Addis Ababa.
const START = new Date("2026-12-01T07:00:00Z");

function setup() {
  let now = START;
  const repo = new MemoryRepository(() => now);
  const tracking = new Tracking(repo, () => now);
  const sent: string[] = [];
  const reply: Reply = (text) => {
    sent.push(text);
    return Promise.resolve();
  };
  const advance = (days: number) => {
    now = new Date(now.getTime() + days * DAY_MS);
  };
  const notify = vi.fn<(text: string) => Promise<void>>(() => Promise.resolve());
  const remind = () => runFollowups(repo, notify, now);
  return { repo, tracking, sent, reply, advance, notify, remind };
}

async function sentJob(ctx: ReturnType<typeof setup>) {
  const job = await ctx.repo.createJob(testJob());
  await ctx.tracking.setStatus(job.id, "sent", ctx.reply);
  return job.id;
}

describe("follow-up reminders", () => {
  it("asks once, after the configured number of days", async () => {
    const ctx = setup();
    await sentJob(ctx);
    ctx.advance(4);
    expect(await ctx.remind()).toBe(0);
    ctx.advance(1);
    expect(await ctx.remind()).toBe(1);
    expect(ctx.notify.mock.calls[0]?.[0]).toBe(
      "No reply from Kifiya Ledger Labs in 5 days. Want a short follow-up?",
    );
    ctx.advance(1);
    expect(await ctx.remind()).toBe(0);
  });

  it("runs only once per day", async () => {
    const ctx = setup();
    await ctx.remind();
    await sentJob(ctx);
    await ctx.repo.updateJob((await ctx.repo.recentJobs(1))[0]?.id ?? "", {
      followupDueAt: START,
    });
    expect(await ctx.remind()).toBe(0);
  });

  it("waits until 09:00 local time", async () => {
    const ctx = setup();
    const early = new Date("2026-12-01T05:30:00Z");
    expect(localDateAndHour(early, "Africa/Addis_Ababa")).toEqual({
      date: "2026-12-01",
      hour: 8,
    });
    await runFollowups(ctx.repo, ctx.notify, early);
    expect((await ctx.repo.getSettings()).followupsLastRun).toBeNull();
  });

  it("asks again after a snooze, but not after a reply or a sent follow-up", async () => {
    const ctx = setup();
    const snoozed = await sentJob(ctx);
    const answered = await sentJob(ctx);
    const followed = await sentJob(ctx);
    await ctx.tracking.setStatus(answered, "replied", ctx.reply);
    await ctx.tracking.setStatus(followed, "sent", ctx.reply);
    ctx.advance(5);
    expect(await ctx.remind()).toBe(1);
    await ctx.tracking.snooze(snoozed, ctx.reply);
    ctx.advance(3);
    expect(await ctx.remind()).toBe(1);
  });
});

describe("Tracking", () => {
  it("counts reply rate and interviews from the history", async () => {
    const ctx = setup();
    const first = await sentJob(ctx);
    await sentJob(ctx);
    await ctx.tracking.setStatus(first, "replied", ctx.reply);
    await ctx.tracking.setStatus(first, "interview", ctx.reply);
    await ctx.tracking.stats(ctx.reply);
    expect(ctx.sent.at(-1)).toContain("Sent: 2");
    expect(ctx.sent.at(-1)).toContain("Replied: 1 · Reply rate: 50%");
    expect(ctx.sent.at(-1)).toContain("Interviews: 1 in the last 4 weeks");
  });

  it("changes settings within limits", async () => {
    const ctx = setup();
    await ctx.tracking.settings("followup 7", ctx.reply);
    await ctx.tracking.settings("note 900", ctx.reply);
    expect(ctx.sent.at(-1)).toContain("Use /settings");
    expect(await ctx.repo.getSettings()).toMatchObject({
      followupDays: 7,
      connectionNoteLimit: 200,
    });
  });

  it("handles buttons for jobs that no longer exist", async () => {
    const ctx = setup();
    await ctx.tracking.setStatus("gone", "sent", ctx.reply);
    await ctx.tracking.show("gone", ctx.reply);
    expect(ctx.sent).toEqual([expect.stringContaining("can't find"), expect.anything()]);
  });
});
