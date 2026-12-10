import type { InlineKeyboard } from "grammy";
import type { Logger } from "pino";
import type { Repository } from "@applyvue/core/repository";
import { DAY_MS, jobLabel } from "../bot/format.js";
import { reminderKeyboard } from "../bot/tracking.js";

const RUN_HOUR = 9;
const CHECK_EVERY_MS = 10 * 60 * 1000;

export type Notify = (text: string, keyboard: InlineKeyboard) => Promise<unknown>;

export function localDateAndHour(now: Date, timeZone: string): { date: string; hour: number } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return { date: `${get("year")}-${get("month")}-${get("day")}`, hour: Number(get("hour")) };
}

export async function runFollowups(
  repo: Repository,
  notify: Notify,
  now = new Date(),
): Promise<number> {
  const settings = await repo.getSettings();
  const { date, hour } = localDateAndHour(now, settings.timezone);
  if (hour < RUN_HOUR || settings.followupsLastRun === date) return 0;

  let asked = 0;
  for (const record of await repo.sentJobs()) {
    if (!record.followupDueAt || record.followupDueAt > now || record.followupPromptedAt) continue;
    const days = Math.floor((now.getTime() - (record.sentAt ?? now).getTime()) / DAY_MS);
    await notify(
      `No reply from ${record.job.company.value ?? jobLabel(record)} in ${days} days. Want a short follow-up?`,
      reminderKeyboard(record.id),
    );
    await repo.updateJob(record.id, { followupPromptedAt: now });
    asked++;
  }
  await repo.updateSettings({ followupsLastRun: date });
  return asked;
}

export function startFollowupScheduler(
  repo: Repository,
  notify: Notify,
  logger: Logger,
  // True while the v1 worker sends the reminders instead (the owner's chat is linked).
  paused: () => Promise<boolean> = () => Promise.resolve(false),
): () => void {
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      if (await paused()) return;
      const asked = await runFollowups(repo, notify);
      if (asked) logger.info({ asked }, "follow-up reminders sent");
    } catch (error) {
      logger.error({ err: error }, "follow-up run failed");
    } finally {
      running = false;
    }
  };
  void tick();
  const timer = setInterval(() => void tick(), CHECK_EVERY_MS);
  timer.unref();
  return () => {
    clearInterval(timer);
  };
}
