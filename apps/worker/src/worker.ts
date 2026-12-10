import { PgBoss } from "pg-boss";
import pg from "pg";
import type { Logger } from "pino";
import {
  followupJobKey,
  listDue,
  logDue,
  promptFollowup,
  type Db,
  type DueFollowup,
  type Notify,
} from "./followups.js";

// Queue names. Every job that acts on a row carries a key so the same work is never queued twice.
export const QUEUES = {
  scanFollowups: "followups-scan",
  followupDue: "followup-due",
  expireLinkTokens: "expire-link-tokens",
} as const;

export interface WorkerOptions {
  /** Direct (session) Postgres connection string. pg-boss keeps its tables in the `pgboss` schema. */
  connectionString: string;
  notify: Notify;
  logger: Logger;
  /** Web app origin, for links in reminders. */
  appUrl?: string | undefined;
}

export interface Worker {
  stop(): Promise<void>;
}

// JSON turns dates into strings; this puts them back.
type DueJob = Omit<DueFollowup, "due_at" | "sent_at"> & { due_at: string; sent_at: string | null };

function poolDb(pool: pg.Pool): Db {
  return {
    async query<T>(sql: string, params?: unknown[]) {
      return (await pool.query(sql, params)).rows as T[];
    },
    async transaction(run) {
      const client = await pool.connect();
      try {
        await client.query("begin");
        const result = await run({
          query: async <T>(sql: string, params?: unknown[]) =>
            (await client.query(sql, params)).rows as T[],
        });
        await client.query("commit");
        return result;
      } catch (error) {
        await client.query("rollback").catch(() => undefined);
        throw error;
      } finally {
        client.release();
      }
    },
  };
}

/**
 * Starts pg-boss and the job handlers. During the free hosting phase this runs inside the bot's
 * process (ADR 0005), so connection pools are kept small.
 */
export async function startWorker(options: WorkerOptions): Promise<Worker> {
  const { logger } = options;
  const pool = new pg.Pool({ connectionString: options.connectionString, max: 2 });
  const db = poolDb(pool);
  const boss = new PgBoss({ connectionString: options.connectionString, max: 2 });
  boss.on("error", (err: unknown) => {
    logger.error({ err }, "job queue error");
  });
  await boss.start();

  await boss.createQueue(QUEUES.scanFollowups, { policy: "exclusive" });
  // `exclusive`: one queued or running job per key, so a second scan cannot queue the same reminder.
  await boss.createQueue(QUEUES.followupDue, {
    policy: "exclusive",
    retryLimit: 5,
    retryDelay: 60,
    retryBackoff: true,
  });
  await boss.createQueue(QUEUES.expireLinkTokens, { policy: "exclusive" });

  // Every 10 minutes: queue a job per due reminder. The database decides what is due, including
  // the 9:00 local time rule.
  await boss.schedule(QUEUES.scanFollowups, "*/10 * * * *");
  await boss.work(QUEUES.scanFollowups, async () => {
    const due = await listDue(db);
    for (const row of due) {
      await boss.send(QUEUES.followupDue, row, { singletonKey: followupJobKey(row) });
    }
    logDue(logger, due.length);
  });

  await boss.work<DueJob>(QUEUES.followupDue, async (jobs) => {
    for (const job of jobs) {
      const due: DueFollowup = {
        ...job.data,
        due_at: new Date(job.data.due_at),
        sent_at: job.data.sent_at ? new Date(job.data.sent_at) : null,
      };
      const sent = await promptFollowup(db, due, options.notify, { appUrl: options.appUrl });
      logger.info({ followup: due.followup_id, sent }, "follow-up reminder");
    }
  });

  await boss.schedule(QUEUES.expireLinkTokens, "15 3 * * *");
  await boss.work(QUEUES.expireLinkTokens, async () => {
    const [row] = await db.query<{ removed: number }>(
      "select app.delete_expired_link_tokens() as removed",
    );
    logger.info({ removed: row?.removed ?? 0 }, "expired link tokens removed");
  });

  // Scan once now too: after a restart (Render's free service sleeps) reminders go out at once
  // instead of waiting for the next tick. The exclusive queue drops it if a scan is already queued or running.
  await boss.send(QUEUES.scanFollowups, {});

  logger.info("worker started");
  return {
    async stop() {
      await boss.stop({ graceful: true, timeout: 20_000 });
      await pool.end();
    },
  };
}
