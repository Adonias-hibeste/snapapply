import type { Logger } from "pino";
import { escapeHtml, type Mailer } from "@applyvue/core/mail";

const DAY_MS = 24 * 60 * 60 * 1000;

/** A reminder the database says is due (see app.due_followups). */
export interface DueFollowup {
  followup_id: string;
  application_id: string;
  sequence: number;
  due_at: Date;
  sent_at: Date | null;
  /** The linked Telegram chat, if any. */
  chat_id: string | null;
  /** The owner's address when email reminders are on. */
  email: string | null;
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

/** The reminder as an email to the user (never to the client). */
export function reminderEmail(due: DueFollowup, now: Date, url: string | undefined) {
  const line = reminderText(due, now);
  const about = due.company
    ? ` with ${due.company}`
    : due.title
      ? ` on "${due.title.slice(0, 80)}"`
      : "";
  const subject = `Follow up${about}?`;
  const open = url ? `Open it in Applyvue to write a short follow-up: ${url}` : "";
  return {
    subject,
    text: [line, open, "You get this because email reminders are on in Settings."]
      .filter(Boolean)
      .join("\n\n"),
    html: [
      `<p>${escapeHtml(line)}</p>`,
      url ? `<p><a href="${escapeHtml(url)}">Write a follow-up in Applyvue</a></p>` : "",
      `<p style="color:#777;font-size:12px">You get this because email reminders are on in Settings.</p>`,
    ].join(""),
  };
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
  options: { appUrl?: string | undefined; now?: Date; mailer?: Mailer | undefined } = {},
): Promise<boolean> {
  const now = options.now ?? new Date();
  const url = options.appUrl
    ? new URL(`/app/applications/${due.application_id}`, options.appUrl).toString()
    : undefined;
  // Nowhere to send it (email only, and this worker has no mail set up): leave it open.
  if (!due.chat_id && !(due.email && options.mailer)) return Promise.resolve(false);
  return db.transaction(async (tx) => {
    const [row] = await tx.query<{ marked: boolean }>(
      "select app.mark_followup_prompted($1, $2) as marked",
      [due.followup_id, due.due_at],
    );
    if (!row?.marked) return false;
    // Email first: its idempotency key makes a retry safe, so a Telegram failure after it does
    // not send the email twice.
    if (due.email && options.mailer) {
      await options.mailer.send({
        fromName: "",
        to: due.email,
        ...reminderEmail(due, now, url),
        idempotencyKey: followupJobKey(due),
      });
    }
    if (due.chat_id) {
      await notify({
        chatId: due.chat_id,
        applicationId: due.application_id,
        text: reminderText(due, now),
        url,
      });
    }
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
