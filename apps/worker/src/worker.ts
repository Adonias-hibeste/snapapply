import { PgBoss } from "pg-boss";
import { expireExports, makeExport } from "./export/make.js";
import type { FileStore } from "./export/storage.js";
import pg from "pg";
import type { Mailer } from "@applyvue/core/mail";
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
import { readCapture, type CaptureReaderOptions } from "./capture/read.js";
import { scoreJob, type FitScorerOptions } from "./fit/score.js";
import { writeDraft, type DraftWriterOptions } from "./draft/write.js";
import { buildVoice, type VoiceBuilderOptions } from "./voice/build.js";
import { readSource, type SourceReaderOptions } from "./sources/read.js";
import type { PdfRenderer } from "./deal/pdf.js";
import { finishSigned } from "./deal/signed.js";
import { demoSafeMailer, demoSafeProvider, forWorkspace } from "./demo.js";

// Queue names. Every job that acts on a row carries a key so the same work is never queued twice.
export const QUEUES = {
  scanFollowups: "followups-scan",
  followupDue: "followup-due",
  expireLinkTokens: "expire-link-tokens",
  scanSources: "sources-scan",
  readSource: "read-source",
  scanCaptures: "captures-scan",
  readCapture: "read-capture",
  scanFits: "fits-scan",
  scoreFit: "score-fit",
  scanDrafts: "drafts-scan",
  writeDraft: "write-draft",
  scanVoices: "voices-scan",
  buildVoice: "build-voice",
  scanSigned: "signed-scan",
  finishSigned: "signed-finish",
  expireDealLinks: "deal-links-expire",
  pruneRates: "rate-limits-prune",
  makeExport: "export-make",
  scanExports: "exports-scan",
  resetDemo: "demo-reset",
} as const;

export interface WorkerOptions {
  /** Direct (session) Postgres connection string. pg-boss keeps its tables in the `pgboss` schema. */
  connectionString: string;
  notify: Notify;
  logger: Logger;
  /** Email for reminders; without it, reminders go to Telegram only. */
  mailer?: Mailer | undefined;
  /** Web app origin, for links in reminders. */
  appUrl?: string | undefined;
  /** Reading CVs, websites and notes into library suggestions. Off when not given. */
  sources?: Omit<SourceReaderOptions, "logger" | "notify" | "appUrl"> | undefined;
  /** Reading jobs captured on the web. Off when not given. */
  captures?: Omit<CaptureReaderOptions, "logger"> | undefined;
  /** Scoring jobs against the proof library. Off when not given. */
  fit?: Omit<FitScorerOptions, "logger"> | undefined;
  /** Proposal drafts for the web app; off unless given. */
  drafts?: Omit<DraftWriterOptions, "logger"> | undefined;
  /** Prints signed deals to PDF (headless Chromium). Without it signed copies go as HTML. */
  pdfRenderer?: PdfRenderer | undefined;
  /** Data exports (needs the storage key to read files and write the archive). Off when not given. */
  exports?: { files: FileStore } | undefined;
  /** Building voice profiles from the user's samples. Off when not given. */
  voice?: Omit<VoiceBuilderOptions, "logger"> | undefined;
  /** Rebuilds the public demo every hour (D88). Off when not given. */
  resetDemo?: (() => Promise<unknown>) | undefined;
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
export async function startWorker(given: WorkerOptions): Promise<Worker> {
  const options = demoSafe(given);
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
      const sent = await forWorkspace(db, "application", due.application_id, () =>
        promptFollowup(db, due, options.notify, {
          appUrl: options.appUrl,
          mailer: options.mailer,
        }),
      );
      logger.info({ followup: due.followup_id, sent }, "follow-up reminder");
    }
  });

  await boss.schedule(QUEUES.expireLinkTokens, "15 3 * * *");
  await boss.work(QUEUES.expireLinkTokens, async () => {
    const [row] = await db.query<{ removed: number }>(
      "select app.delete_expired_link_tokens() as removed",
    );
    logger.info({ removed: row?.removed ?? 0 }, "expired link tokens removed");
    const [old] = await db.query<{ removed: number }>(
      "select app.delete_old_notifications() as removed",
    );
    logger.info({ removed: old?.removed ?? 0 }, "old notifications removed");
  });

  // Database notifications by channel, served by one listening connection.
  const channels: Record<string, (id: string) => void> = {};
  if (options.sources) {
    channels.knowledge_source_pending = await startSourceReading(
      boss,
      db,
      options,
      options.sources,
    );
  }
  if (options.captures) {
    channels.job_capture_pending = await startCaptureReading(boss, db, options, options.captures);
  }
  if (options.fit) {
    channels.job_fit_pending = await startFitScoring(boss, db, options, options.fit);
  }
  if (options.drafts) {
    channels.application_draft_pending = await startDrafting(boss, db, options, options.drafts);
  }
  if (options.voice) {
    channels.voice_profile_pending = await startVoiceBuilding(boss, db, options, options.voice);
  }
  channels.deal_signed = await startSigned(boss, db, options);
  // Every hour: the web app's rate-limit windows older than two hours.
  await boss.createQueue(QUEUES.pruneRates, { policy: "exclusive" });
  await boss.schedule(QUEUES.pruneRates, "17 * * * *");
  await boss.work(QUEUES.pruneRates, async () => {
    await db.query("select app.prune_rate_counters()");
  });
  if (options.resetDemo) {
    const reset = options.resetDemo;
    // Every hour on the hour, and once at start so a fresh deploy has a demo at once.
    await boss.createQueue(QUEUES.resetDemo, { policy: "exclusive" });
    await boss.schedule(QUEUES.resetDemo, "0 * * * *");
    await boss.work(QUEUES.resetDemo, async () => {
      await reset();
      logger.info("demo rebuilt");
    });
    await boss.send(QUEUES.resetDemo, {});
  }
  if (options.exports) {
    channels.data_export_pending = await startExports(boss, db, logger, options.exports.files);
  }
  if (Object.keys(channels).length) {
    listener = listen(options.connectionString, channels, logger);
  }

  // Scan once now too: after a restart (Render's free service sleeps) reminders go out at once
  // instead of waiting for the next tick. The exclusive queue drops it if a scan is already queued or running.
  await boss.send(QUEUES.scanFollowups, {});

  logger.info("worker started");
  return {
    async stop() {
      listener?.close();
      await boss.stop({ graceful: true, timeout: 20_000 });
      await pool.end();
    },
  };
}

let listener: { close(): void } | undefined;

/** AI and email that respect the demo: stand-in model and no mail inside demo jobs (D88). */
function demoSafe(options: WorkerOptions): WorkerOptions {
  const wrap = <T extends { provider: Parameters<typeof demoSafeProvider>[0] }>(
    o: T | undefined,
  ) => (o ? { ...o, provider: demoSafeProvider(o.provider) } : undefined);
  return {
    ...options,
    mailer: demoSafeMailer(options.mailer),
    sources: wrap(options.sources),
    captures: wrap(options.captures),
    fit: wrap(options.fit),
    drafts: wrap(options.drafts),
    voice: wrap(options.voice),
  };
}

async function startSourceReading(
  boss: PgBoss,
  db: Db,
  options: WorkerOptions,
  sources: NonNullable<WorkerOptions["sources"]>,
): Promise<(id: string) => void> {
  const { logger } = options;
  const reader: SourceReaderOptions = {
    ...sources,
    notify: options.notify,
    appUrl: options.appUrl,
    logger,
  };
  await boss.createQueue(QUEUES.scanSources, { policy: "exclusive" });
  // One job per source at a time; a model or network failure retries twice.
  await boss.createQueue(QUEUES.readSource, {
    policy: "exclusive",
    retryLimit: 2,
    retryDelay: 30,
  });
  const queue = (id: string) => boss.send(QUEUES.readSource, { id }, { singletonKey: id });

  await boss.work<{ id: string }>(QUEUES.readSource, async (jobs) => {
    for (const job of jobs) {
      await forWorkspace(db, "source", job.data.id, () => readSource(db, job.data.id, reader));
    }
  });

  // Every minute: anything pending (a missed notification) and anything stuck in "reading" for
  // ten minutes (the process stopped mid-read) is queued again.
  await boss.schedule(QUEUES.scanSources, "* * * * *");
  await boss.work(QUEUES.scanSources, async () => {
    await db.query(
      `update public.knowledge_sources set status = 'pending'
       where status = 'reading' and updated_at < now() - interval '10 minutes'`,
    );
    const pending = await db.query<{ id: string }>(
      `select id from public.knowledge_sources where status = 'pending' order by created_at limit 20`,
    );
    for (const row of pending) await queue(row.id);
  });

  // The database announces new sources so reading starts within seconds.
  return (id) => {
    void queue(id).catch((err: unknown) => {
      logger.error({ err }, "could not queue a source");
    });
  };
}

async function startCaptureReading(
  boss: PgBoss,
  db: Db,
  options: WorkerOptions,
  captures: NonNullable<WorkerOptions["captures"]>,
): Promise<(id: string) => void> {
  const { logger } = options;
  const reader: CaptureReaderOptions = { ...captures, logger };
  await boss.createQueue(QUEUES.scanCaptures, { policy: "exclusive" });
  await boss.createQueue(QUEUES.readCapture, {
    policy: "exclusive",
    retryLimit: 2,
    retryDelay: 30,
  });
  const queue = (id: string) => boss.send(QUEUES.readCapture, { id }, { singletonKey: id });

  await boss.work<{ id: string }>(QUEUES.readCapture, async (jobs) => {
    for (const job of jobs) {
      await forWorkspace(db, "job", job.data.id, () => readCapture(db, job.data.id, reader));
    }
  });

  // Every minute: missed notifications, and reads stuck for ten minutes after a restart.
  await boss.schedule(QUEUES.scanCaptures, "* * * * *");
  await boss.work(QUEUES.scanCaptures, async () => {
    await db.query(
      `update public.jobs set capture_status = 'pending'
       where capture_status = 'reading' and updated_at < now() - interval '10 minutes'`,
    );
    const pending = await db.query<{ id: string }>(
      `select id from public.jobs where capture_status = 'pending' order by created_at limit 20`,
    );
    for (const row of pending) await queue(row.id);
  });

  return (id) => {
    void queue(id).catch((err: unknown) => {
      logger.error({ err }, "could not queue a capture");
    });
  };
}

async function startFitScoring(
  boss: PgBoss,
  db: Db,
  options: WorkerOptions,
  fit: NonNullable<WorkerOptions["fit"]>,
): Promise<(id: string) => void> {
  const { logger } = options;
  const scorer: FitScorerOptions = { ...fit, logger };
  await boss.createQueue(QUEUES.scanFits, { policy: "exclusive" });
  await boss.createQueue(QUEUES.scoreFit, { policy: "exclusive", retryLimit: 2, retryDelay: 30 });
  const queue = (id: string) => boss.send(QUEUES.scoreFit, { id }, { singletonKey: id });

  await boss.work<{ id: string }>(QUEUES.scoreFit, async (jobs) => {
    for (const job of jobs) {
      await forWorkspace(db, "job", job.data.id, () => scoreJob(db, job.data.id, scorer));
    }
  });

  // Every minute: missed notifications, and scores stuck for ten minutes after a restart.
  await boss.schedule(QUEUES.scanFits, "* * * * *");
  await boss.work(QUEUES.scanFits, async () => {
    await db.query(
      `update public.jobs set fit_status = 'pending'
       where fit_status = 'scoring' and updated_at < now() - interval '10 minutes'`,
    );
    const pending = await db.query<{ id: string }>(
      `select id from public.jobs where fit_status = 'pending' order by created_at limit 20`,
    );
    for (const row of pending) await queue(row.id);
  });

  return (id) => {
    void queue(id).catch((err: unknown) => {
      logger.error({ err }, "could not queue a fit score");
    });
  };
}

async function startDrafting(
  boss: PgBoss,
  db: Db,
  options: WorkerOptions,
  drafts: NonNullable<WorkerOptions["drafts"]>,
): Promise<(id: string) => void> {
  const { logger } = options;
  const writer: DraftWriterOptions = { ...drafts, logger };
  await boss.createQueue(QUEUES.scanDrafts, { policy: "exclusive" });
  // No automatic retry: a draft costs several model calls, and failures are shown to the user.
  await boss.createQueue(QUEUES.writeDraft, { policy: "exclusive", retryLimit: 0 });
  const queue = (id: string) => boss.send(QUEUES.writeDraft, { id }, { singletonKey: id });

  await boss.work<{ id: string }>(QUEUES.writeDraft, async (jobs) => {
    for (const job of jobs) {
      await forWorkspace(db, "application", job.data.id, () => writeDraft(db, job.data.id, writer));
    }
  });

  // Every minute: missed notifications, and drafts stuck for ten minutes after a restart.
  await boss.schedule(QUEUES.scanDrafts, "* * * * *");
  await boss.work(QUEUES.scanDrafts, async () => {
    await db.query(
      `update public.applications set draft_status = 'pending'
       where draft_status = 'drafting' and updated_at < now() - interval '10 minutes'`,
    );
    const pending = await db.query<{ id: string }>(
      `select id from public.applications where draft_status = 'pending'
       order by updated_at limit 20`,
    );
    for (const row of pending) await queue(row.id);
  });

  return (id) => {
    void queue(id).catch((err: unknown) => {
      logger.error({ err }, "could not queue a draft");
    });
  };
}

async function startVoiceBuilding(
  boss: PgBoss,
  db: Db,
  options: WorkerOptions,
  voice: NonNullable<WorkerOptions["voice"]>,
): Promise<(id: string) => void> {
  const { logger } = options;
  const builder: VoiceBuilderOptions = { ...voice, logger };
  await boss.createQueue(QUEUES.scanVoices, { policy: "exclusive" });
  await boss.createQueue(QUEUES.buildVoice, { policy: "exclusive", retryLimit: 2, retryDelay: 30 });
  const queue = (id: string) => boss.send(QUEUES.buildVoice, { id }, { singletonKey: id });

  await boss.work<{ id: string }>(QUEUES.buildVoice, async (jobs) => {
    for (const job of jobs) {
      await forWorkspace(db, "workspace", job.data.id, () => buildVoice(db, job.data.id, builder));
    }
  });

  // Every minute: missed notifications, and builds stuck for ten minutes after a restart.
  await boss.schedule(QUEUES.scanVoices, "* * * * *");
  await boss.work(QUEUES.scanVoices, async () => {
    await db.query(
      `update public.voice_profiles set status = 'pending'
       where status = 'building' and updated_at < now() - interval '10 minutes'`,
    );
    const pending = await db.query<{ workspace_id: string }>(
      `select workspace_id from public.voice_profiles where status = 'pending' limit 20`,
    );
    for (const row of pending) await queue(row.workspace_id);
  });

  return (id) => {
    void queue(id).catch((err: unknown) => {
      logger.error({ err }, "could not queue a voice build");
    });
  };
}

/** LISTEN on channels with one connection of its own, reconnecting after errors. */
function listen(
  connectionString: string,
  channels: Record<string, (payload: string) => void>,
  logger: Logger,
): { close(): void } {
  let closed = false;
  let client: pg.Client | undefined;
  const connect = () => {
    if (closed) return;
    client = new pg.Client({ connectionString });
    client.on("notification", (msg) => {
      if (msg.payload) channels[msg.channel]?.(msg.payload);
    });
    client.on("error", (err) => {
      logger.warn({ err }, "listen connection lost; the minute scan covers the gap");
      void client?.end().catch(() => undefined);
      setTimeout(connect, 30_000).unref();
    });
    client
      .connect()
      // Channel names are fixed in code, never user input.
      .then(() =>
        client?.query(
          Object.keys(channels)
            .map((c) => `listen ${c};`)
            .join(" "),
        ),
      )
      .catch((err: unknown) => {
        logger.warn({ err }, "listen failed; the minute scan covers the gap");
        setTimeout(connect, 30_000).unref();
      });
  };
  connect();
  return {
    close() {
      closed = true;
      void client?.end().catch(() => undefined);
    },
  };
}

/** Signed deals: the PDF, then the signed copies by email (M5 step 11). */
async function startSigned(
  boss: PgBoss,
  db: Db,
  options: WorkerOptions,
): Promise<(id: string) => void> {
  const { logger } = options;
  const signing = { renderer: options.pdfRenderer, mailer: options.mailer, logger };
  await boss.createQueue(QUEUES.scanSigned, { policy: "exclusive" });
  // A failed email retries; the PDF itself is tried once and then shown as failed in the app.
  await boss.createQueue(QUEUES.finishSigned, {
    policy: "exclusive",
    retryLimit: 3,
    retryDelay: 60,
    retryBackoff: true,
  });
  const queue = (id: string) => boss.send(QUEUES.finishSigned, { id }, { singletonKey: id });

  await boss.work<{ id: string }>(QUEUES.finishSigned, async (jobs) => {
    for (const job of jobs) {
      await forWorkspace(db, "dealSend", job.data.id, () => finishSigned(db, job.data.id, signing));
    }
  });

  // Every minute: missed notifications, and PDFs stuck for ten minutes after a restart.
  await boss.schedule(QUEUES.scanSigned, "* * * * *");
  await boss.work(QUEUES.scanSigned, async () => {
    await db.query(
      `update public.deal_sends set pdf_status = 'pending'
       where pdf_status = 'rendering' and pdf_updated_at < now() - interval '10 minutes'`,
    );
    const waiting = await db.query<{ id: string }>(
      `select id from public.deal_sends
       where completed_at is not null
         and (($1 and pdf_status = 'pending') or ($2 and copies_sent_at is null))
       order by completed_at limit 20`,
      [signing.renderer !== undefined, signing.mailer !== undefined],
    );
    for (const row of waiting) await queue(row.id);
  });

  // Every 15 minutes: deal links whose end date passed unanswered are told to the user once.
  await boss.createQueue(QUEUES.expireDealLinks, { policy: "exclusive" });
  await boss.schedule(QUEUES.expireDealLinks, "*/15 * * * *");
  await boss.work(QUEUES.expireDealLinks, async () => {
    const [row] = await db.query<{ told: number }>(
      "select app.notify_expired_deal_links() as told",
    );
    if (row?.told) logger.info({ told: row.told }, "expired deal links");
  });

  return (id) => {
    void queue(id).catch((err: unknown) => {
      logger.error({ err }, "could not queue a signed deal");
    });
  };
}

async function startExports(
  boss: PgBoss,
  db: Db,
  logger: Logger,
  files: FileStore,
): Promise<(id: string) => void> {
  await boss.createQueue(QUEUES.makeExport, { policy: "exclusive" });
  await boss.createQueue(QUEUES.scanExports, { policy: "exclusive" });
  const queue = (id: string) => boss.send(QUEUES.makeExport, { id }, { singletonKey: id });
  await boss.work<{ id: string }>(QUEUES.makeExport, async (jobs) => {
    for (const job of jobs) await makeExport(db, job.data.id, { files, logger });
  });
  // Every five minutes: requests missed while asleep, stuck exports, and expired archives.
  await boss.schedule(QUEUES.scanExports, "*/5 * * * *");
  await boss.work(QUEUES.scanExports, async () => {
    const removed = await expireExports(db, files);
    if (removed) logger.info({ removed }, "expired data exports deleted");
    const waiting = await db.query<{ id: string }>(
      "select id from public.data_exports where status = 'pending' order by created_at limit 10",
    );
    for (const row of waiting) await queue(row.id);
  });
  return (id) => {
    void queue(id).catch((err: unknown) => {
      logger.error({ err }, "could not queue a data export");
    });
  };
}
