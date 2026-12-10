import type { Logger } from "pino";

const DAY_MS = 24 * 60 * 60 * 1000;

/** A reminder the database says is due (see app.due_followups). */
export interface DueFollowup {
  followup_id: string;
  application_id: string;
  sequence: number;
  due_at: Date;
  sent_at: Date | null;
  chat_id: string;
  title: string | null;
  company: string | null;
}

/** What the worker needs from a database connection: a query, and a transaction. */
export interface Db {
  query<T>(sql: string, params?: unknown[]): Promise<T[]>;
  transaction<T>(run: (tx: Pick<Db, "query">) => Promise<T>): Promise<T>;
}

export interface Reminder {
  chatId: string;
  /** Set for follow-up reminders, so the bot can add its buttons. */
  applicationId?: string | undefined;
  text: string;
  /** Link to the application in the web app, when the app URL is known. */
  url?: string | undefined;
}

/** Sends a reminder to Telegram. Supplied by the bot so the worker does not depend on grammY. */
export type Notify = (reminder: Reminder) => Promise<unknown>;

export function reminderText(due: DueFollowup, now: Date): string {
  const from = due.company
    ? `from ${due.company}`
    : `on ${due.title ? `"${due.title}"` : "this application"}`;
  const days = due.sent_at
    ? Math.max(1, Math.floor((now.getTime() - due.sent_at.getTime()) / DAY_MS))
    : null;
  const since = days ? ` in ${String(days)} ${days === 1 ? "day" : "days"}` : "";
  return `No reply ${from}${since}. Want a short follow-up?`;
}

export function listDue(db: Db, now = new Date(), limit = 100): Promise<DueFollowup[]> {
  return db.query<DueFollowup>("select * from app.due_followups($1, $2)", [now, limit]);
}

/**
 * Sends one reminder and marks it prompted, inside one transaction. The row stays locked while
 * Telegram is called: if sending fails the mark is rolled back and the job retries, and a second
 * copy of the same job finds the reminder already prompted and sends nothing.
 */
export async function promptFollowup(
  db: Db,
  due: DueFollowup,
  notify: Notify,
  options: { appUrl?: string | undefined; now?: Date } = {},
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [row] = await tx.query<{ marked: boolean }>(
      "select app.mark_followup_prompted($1, $2) as marked",
      [due.followup_id, due.due_at],
    );
    if (!row?.marked) return false;
    await notify({
      chatId: due.chat_id,
      applicationId: due.application_id,
      text: reminderText(due, options.now ?? new Date()),
      url: options.appUrl
        ? new URL(`/app/applications/${due.application_id}`, options.appUrl).toString()
        : undefined,
    });
    return true;
  });
}

/** Key that makes a reminder's job unique: a snoozed reminder gets a new due time, so a new key. */
export function followupJobKey(due: Pick<DueFollowup, "followup_id" | "due_at">): string {
  return `followup:${due.followup_id}:${String(due.due_at.getTime())}`;
}

export function logDue(logger: Logger, count: number): void {
  if (count) logger.info({ count }, "follow-up reminders queued");
}
