import { describe, expect, it, vi } from "vitest";
import {
  followupJobKey,
  promptFollowup,
  reminderText,
  type Db,
  type DueFollowup,
} from "./followups.js";

const due: DueFollowup = {
  followup_id: "f1",
  application_id: "a1",
  sequence: 1,
  due_at: new Date("2026-12-05T06:00:00Z"),
  sent_at: new Date("2026-12-01T06:00:00Z"),
  chat_id: "700",
  title: "Flutter developer",
  company: "Acme",
};
const now = new Date("2026-12-05T07:00:00Z");

function fakeDb(marked: boolean) {
  const steps: string[] = [];
  const db: Db = {
    query: () => Promise.resolve([]),
    async transaction(run) {
      steps.push("begin");
      try {
        const result = await run({
          query: <T>() => {
            steps.push("mark");
            return Promise.resolve([{ marked }] as T[]);
          },
        });
        steps.push("commit");
        return result;
      } catch (error) {
        steps.push("rollback");
        throw error;
      }
    },
  };
  return { db, steps };
}

describe("reminderText", () => {
  it("names the company and the days since sending", () => {
    expect(reminderText(due, now)).toBe("No reply from Acme in 4 days. Want a short follow-up?");
  });

  it("falls back to the title", () => {
    expect(reminderText({ ...due, company: null }, now)).toBe(
      'No reply on "Flutter developer" in 4 days. Want a short follow-up?',
    );
  });
});

describe("promptFollowup", () => {
  it("sends once and links to the application", async () => {
    const { db, steps } = fakeDb(true);
    const notify = vi.fn(() => Promise.resolve());
    await expect(
      promptFollowup(db, due, notify, { appUrl: "https://app.test", now }),
    ).resolves.toBe(true);
    expect(notify).toHaveBeenCalledWith({
      chatId: "700",
      applicationId: "a1",
      text: "No reply from Acme in 4 days. Want a short follow-up?",
      url: "https://app.test/app/applications/a1",
    });
    expect(steps).toEqual(["begin", "mark", "commit"]);
  });

  it("sends nothing when the reminder was already prompted or snoozed", async () => {
    const { db } = fakeDb(false);
    const notify = vi.fn(() => Promise.resolve());
    await expect(promptFollowup(db, due, notify, { now })).resolves.toBe(false);
    expect(notify).not.toHaveBeenCalled();
  });

  it("rolls the mark back when Telegram fails, so the job retries", async () => {
    const { db, steps } = fakeDb(true);
    const notify = vi.fn(() => Promise.reject(new Error("telegram down")));
    await expect(promptFollowup(db, due, notify, { now })).rejects.toThrow("telegram down");
    expect(steps).toEqual(["begin", "mark", "rollback"]);
  });
});

describe("followupJobKey", () => {
  it("changes when a reminder is snoozed", () => {
    expect(followupJobKey(due)).not.toBe(
      followupJobKey({ ...due, due_at: new Date("2026-12-08T06:00:00Z") }),
    );
  });
});
