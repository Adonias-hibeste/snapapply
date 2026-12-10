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
  email: null,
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

describe("email reminders", () => {
  const mail = { ...due, chat_id: null, email: "me@example.test" };
  const mailer = (send = vi.fn(() => Promise.resolve({ id: "m1" }))) => ({
    provider: "mailpit" as const,
    send,
  });

  it("emails the user, with the application link and a stable key", async () => {
    const { db } = fakeDb(true);
    const notify = vi.fn(() => Promise.resolve());
    const m = mailer();
    await expect(
      promptFollowup(db, mail, notify, { appUrl: "https://app.test", now, mailer: m }),
    ).resolves.toBe(true);
    expect(notify).not.toHaveBeenCalled();
    expect(m.send).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "me@example.test",
        fromName: "",
        subject: "Follow up with Acme?",
        idempotencyKey: followupJobKey(mail),
        text: expect.stringContaining("https://app.test/app/applications/a1") as unknown,
      }),
    );
  });

  it("sends both when a chat is linked too, email first", async () => {
    const { db } = fakeDb(true);
    const order: string[] = [];
    const notify = vi.fn(() => {
      order.push("telegram");
      return Promise.resolve();
    });
    const m = mailer(
      vi.fn(() => {
        order.push("email");
        return Promise.resolve({ id: "m1" });
      }),
    );
    await promptFollowup(db, { ...mail, chat_id: "700" }, notify, { now, mailer: m });
    expect(order).toEqual(["email", "telegram"]);
  });

  it("still marks it with no mailer and no chat: the app shows it", async () => {
    const { db, steps } = fakeDb(true);
    const notify = vi.fn();
    await expect(promptFollowup(db, mail, notify, { now })).resolves.toBe(true);
    expect(notify).not.toHaveBeenCalled();
    expect(steps).toEqual(["begin", "mark", "commit"]);
  });
});

describe("followupJobKey", () => {
  it("changes when a reminder is snoozed", () => {
    expect(followupJobKey(due)).not.toBe(
      followupJobKey({ ...due, due_at: new Date("2026-12-08T06:00:00Z") }),
    );
  });
});
