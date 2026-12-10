import { InlineKeyboard } from "grammy";
import {
  ANSWERED,
  STATUSES,
  type JobRecord,
  type JobStatus,
  type Repository,
} from "@applyvue/core/repository";
import { CHANNEL_LABELS, escapeHtml } from "./render.js";
import { DAY_MS, jobLabel, shortDate, STATUS_LABELS } from "./format.js";
import type { Reply } from "./intake.js";

const LOG_SIZE = 10;
const SNOOZE_DAYS = 3;
const TONES = ["neutral", "warm", "formal", "confident"];

export function statusKeyboard(record: JobRecord): InlineKeyboard {
  const keyboard = new InlineKeyboard();
  const options = STATUSES.filter((s) => s !== "drafted" && s !== record.status);
  options.forEach((status, i) => {
    keyboard.text(STATUS_LABELS[status], `s|${record.id}|${status}`);
    if (i % 3 === 2) keyboard.row();
  });
  keyboard.row().text("Draft follow-up", `f|${record.id}`);
  return keyboard;
}

export const reminderKeyboard = (id: string): InlineKeyboard =>
  new InlineKeyboard()
    .text("Draft follow-up", `f|${id}`)
    .row()
    .text("Mark no reply", `s|${id}|no_reply`)
    .text(`Snooze ${SNOOZE_DAYS} days`, `z|${id}`);

export const isStatus = (value: string): value is JobStatus =>
  (STATUSES as readonly string[]).includes(value);

// Changes a job's status and its follow-up date. Used by the bot buttons and by the app.
export async function applyStatus(
  repo: Repository,
  record: JobRecord,
  status: JobStatus,
  now: Date,
): Promise<string> {
  if (status !== "sent") {
    await repo.updateJob(record.id, { status, followupDueAt: null });
    return `${jobLabel(record)}: ${STATUS_LABELS[status]}.`;
  }
  if (record.status === "sent") {
    await repo.updateJob(record.id, { followupDueAt: null });
    return `Noted. I won't remind you about ${jobLabel(record)} again.`;
  }
  const { followupDays } = await repo.getSettings();
  await repo.updateJob(record.id, {
    status: "sent",
    sentAt: now,
    followupDueAt: new Date(now.getTime() + followupDays * DAY_MS),
    followupPromptedAt: null,
  });
  return `Marked as sent: ${jobLabel(record)}. I'll check with you in ${followupDays} days.`;
}

export async function snoozeFollowup(repo: Repository, id: string, now: Date): Promise<Date> {
  const due = new Date(now.getTime() + SNOOZE_DAYS * DAY_MS);
  await repo.updateJob(id, { followupDueAt: due, followupPromptedAt: null });
  return due;
}

export class Tracking {
  constructor(
    private readonly repo: Repository,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async setStatus(id: string, status: string, reply: Reply): Promise<void> {
    const record = await this.repo.getJob(id);
    if (!record || !isStatus(status)) {
      await reply("I can't find that job any more.");
      return;
    }
    await reply(await applyStatus(this.repo, record, status, this.now()));
  }

  async snooze(id: string, reply: Reply): Promise<void> {
    const record = await this.repo.getJob(id);
    if (record?.status !== "sent") {
      await reply("That job is not waiting for an answer.");
      return;
    }
    await snoozeFollowup(this.repo, id, this.now());
    await reply(`I'll ask again about ${jobLabel(record)} in ${SNOOZE_DAYS} days.`);
  }

  async log(reply: Reply): Promise<void> {
    const jobs = await this.repo.recentJobs(LOG_SIZE);
    if (jobs.length === 0) {
      await reply("No applications yet.");
      return;
    }
    const { timezone } = await this.repo.getSettings();
    const keyboard = new InlineKeyboard();
    const lines = jobs.map((record, i) => {
      keyboard.text(String(i + 1), `j|${record.id}`);
      if (i % 5 === 4) keyboard.row();
      return `${i + 1}. ${shortDate(record.createdAt, timezone)} · ${escapeHtml(jobLabel(record).slice(0, 80))} · <b>${STATUS_LABELS[record.status]}</b>`;
    });
    await reply(`<b>Recent applications</b>\n${lines.join("\n")}\n\nTap a number to update it.`, {
      html: true,
      keyboard,
    });
  }

  async show(id: string, reply: Reply): Promise<void> {
    const record = await this.repo.getJob(id);
    if (!record) {
      await reply("I can't find that job any more.");
      return;
    }
    const { timezone } = await this.repo.getSettings();
    const { job } = record;
    const lines = [
      `<b>${escapeHtml(jobLabel(record))}</b>`,
      `Status: ${STATUS_LABELS[record.status]}`,
      `Channel: ${CHANNEL_LABELS[record.drafts.at(-1)?.channel ?? job.channel]}`,
      `Added: ${shortDate(record.createdAt, timezone)}`,
    ];
    if (record.sentAt) lines.push(`Sent: ${shortDate(record.sentAt, timezone)}`);
    if (job.contact_name.value) lines.push(`Contact: ${escapeHtml(job.contact_name.value)}`);
    if (job.contact_email.value) {
      lines.push(`Email: <code>${escapeHtml(job.contact_email.value)}</code>`);
    }
    if (job.source_url.value) lines.push(`Link: ${escapeHtml(job.source_url.value)}`);
    if (record.note) lines.push(`Note: ${escapeHtml(record.note.slice(0, 300))}`);
    lines.push(`Drafts: ${record.drafts.length}`);
    await reply(lines.join("\n"), { html: true, keyboard: statusKeyboard(record) });
  }

  async stats(reply: Reply): Promise<void> {
    const now = this.now();
    const events = await this.repo.statusEvents();
    const idsWith = (statuses: readonly JobStatus[], since = new Date(0)) =>
      new Set(events.filter((e) => statuses.includes(e.to) && e.at >= since).map((e) => e.jobId));

    const sent = idsWith(["sent"]);
    const answered = [...idsWith(ANSWERED)].filter((id) => sent.has(id)).length;
    const rate = sent.size ? `${Math.round((100 * answered) / sent.size)}%` : "n/a";
    const weekAgo = new Date(now.getTime() - 7 * DAY_MS);
    const fourWeeksAgo = new Date(now.getTime() - 28 * DAY_MS);
    const interviews = idsWith(["interview"], fourWeeksAgo).size;
    const cost = await this.repo.costSince(weekAgo);

    await reply(
      [
        "<b>Stats</b>",
        `Sent: ${sent.size} (${idsWith(["sent"], weekAgo).size} in the last 7 days)`,
        `Replied: ${answered} · Reply rate: ${rate}`,
        `Interviews: ${interviews} in the last 4 weeks, ${(interviews / 4).toFixed(1)} per week`,
        `Offers: ${idsWith(["offer"]).size}`,
        `Model cost, last 7 days: $${cost.toFixed(3)}`,
      ].join("\n"),
      { html: true },
    );
  }

  async followups(reply: Reply): Promise<void> {
    const jobs = await this.repo.sentJobs();
    if (jobs.length === 0) {
      await reply("Nothing is waiting for an answer.");
      return;
    }
    const { timezone } = await this.repo.getSettings();
    const keyboard = new InlineKeyboard();
    const lines = jobs.slice(0, LOG_SIZE).map((record, i) => {
      keyboard.text(String(i + 1), `j|${record.id}`);
      if (i % 5 === 4) keyboard.row();
      const due = !record.followupDueAt
        ? "no reminder"
        : record.followupDueAt <= this.now()
          ? "due now"
          : `reminder ${shortDate(record.followupDueAt, timezone)}`;
      const sent = record.sentAt ? `sent ${shortDate(record.sentAt, timezone)}` : "sent";
      return `${i + 1}. ${escapeHtml(jobLabel(record).slice(0, 80))} · ${sent} · ${due}`;
    });
    await reply(`<b>Waiting for an answer</b>\n${lines.join("\n")}`, { html: true, keyboard });
  }

  async settings(argument: string, reply: Reply): Promise<void> {
    const [name = "", value = ""] = argument.trim().toLowerCase().split(/\s+/);
    const number = Number(value);
    const inRange = (min: number, max: number) =>
      Number.isInteger(number) && number >= min && number <= max;

    if (name === "followup" && inRange(1, 60)) {
      await this.repo.updateSettings({ followupDays: number });
    } else if (name === "note" && inRange(50, 300)) {
      await this.repo.updateSettings({ connectionNoteLimit: number });
    } else if (name === "tone" && TONES.includes(value)) {
      await this.repo.updateSettings({ defaultTone: value });
    } else if (name) {
      await reply(
        `Use /settings followup 1-60, /settings note 50-300, or /settings tone ${TONES.join("|")}.`,
      );
      return;
    }
    const current = await this.repo.getSettings();
    await reply(
      [
        "<b>Settings</b>",
        `Follow-up after: ${current.followupDays} days`,
        `Connection note limit: ${current.connectionNoteLimit} characters`,
        `Default tone: ${current.defaultTone}`,
        "",
        "Change with: /settings followup 7, /settings note 250, /settings tone warm",
      ].join("\n"),
      { html: true },
    );
  }
}
