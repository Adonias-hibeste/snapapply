import { ANSWERED, type JobRecord, type StatusEvent } from "@applyvue/core/repository";
import { channelSpec } from "@applyvue/core/pipeline/channelSpecs";

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_MS = 7 * DAY_MS;

export function applicationSummary(record: JobRecord) {
  const { job } = record;
  const last = record.drafts.at(-1);
  return {
    id: record.id,
    role: job.role.value,
    company: job.company.value,
    contact: job.contact_name.value,
    kind: job.input_kind === "general" ? ("message" as const) : ("application" as const),
    channel: last?.channel ?? job.channel,
    status: record.status,
    versions: record.drafts.length,
    fitScore: record.drafts.find((d) => d.kind === "application")?.content.fit_score ?? null,
    preview: last?.content.body.replace(/\s+/g, " ").trim().slice(0, 160) ?? null,
    createdAt: record.createdAt.toISOString(),
    sentAt: record.sentAt?.toISOString() ?? null,
    followupDueAt: record.followupDueAt?.toISOString() ?? null,
  };
}

type TimelineEntry = { at: string; kind: string; label: string };

export function applicationDetail(record: JobRecord, events: StatusEvent[], noteLimit: number) {
  const { job } = record;
  const timeline: TimelineEntry[] = [
    { at: record.createdAt.toISOString(), kind: "created", label: "Post read" },
  ];
  record.drafts.forEach((draft, i) => {
    if (!draft.createdAt) return;
    const label =
      i === 0
        ? "First draft"
        : draft.kind === "followup"
          ? "Follow-up drafted"
          : draft.kind === "reply"
            ? "Reply drafted"
            : `Version ${i + 1}`;
    timeline.push({ at: draft.createdAt.toISOString(), kind: "draft", label });
  });
  for (const event of events.filter((e) => e.jobId === record.id)) {
    timeline.push({ at: event.at.toISOString(), kind: event.to, label: `Marked ${event.to}` });
  }
  if (record.followupDueAt) {
    timeline.push({
      at: record.followupDueAt.toISOString(),
      kind: "due",
      label: "Follow-up due",
    });
  }
  timeline.sort((a, b) => a.at.localeCompare(b.at));

  return {
    ...applicationSummary(record),
    request: record.note ?? null,
    details: {
      email: job.contact_email.value,
      phone: job.contact_phone.value,
      link: job.source_url.value,
      deadline: job.deadline.value,
      context: job.context,
      requirements: job.requirements,
      asks: job.asks,
      codes: job.codes.map((c) => ({ value: c.value, instruction: c.instruction })),
      questions: job.screening_questions,
      language: job.language,
    },
    versions: record.drafts.map((draft, i) => ({
      number: i + 1,
      kind: draft.kind,
      channel: draft.channel,
      label: channelSpec(draft.kind, draft.channel, { connectionNoteLimit: noteLimit }).label,
      subject: draft.content.subject,
      body: draft.content.body,
      answers: draft.content.form_answers,
      gaps: draft.content.gaps,
      unresolved: draft.unresolved ?? [],
      quality: draft.quality ?? [],
      fitScore: draft.content.fit_score,
      fitReasons: draft.content.fit_reasons,
      instruction: draft.instruction ?? null,
      createdAt: draft.createdAt?.toISOString() ?? null,
    })),
    timeline,
  };
}

const startOfWeek = (date: Date): number => {
  const day = (date.getUTCDay() + 6) % 7;
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() - day);
};

export function computeStats(
  records: JobRecord[],
  events: StatusEvent[],
  now: Date,
  costThisMonth: number,
  weeks = 8,
) {
  // Status history counts, so a job that moved on from "replied" to "interview" still counts as replied.
  const reached = (statuses: readonly string[]) =>
    new Set([
      ...events.filter((e) => statuses.includes(e.to)).map((e) => e.jobId),
      ...records.filter((r) => statuses.includes(r.status)).map((r) => r.id),
    ]);
  const sent = reached(["sent", ...ANSWERED, "no_reply"]);
  const replied = reached(ANSWERED);
  const interviews = reached(["interview", "offer"]);
  const offers = reached(["offer"]);
  const rate = (part: number, whole: number) => (whole ? part / whole : null);

  const thisWeek = startOfWeek(now);
  const perWeek = Array.from({ length: weeks }, (_, i) => {
    const start = thisWeek - (weeks - 1 - i) * WEEK_MS;
    const inWeek = records.filter((r) => {
      const t = r.createdAt.getTime();
      return t >= start && t < start + WEEK_MS;
    });
    return {
      week: new Date(start).toISOString().slice(0, 10),
      drafted: inWeek.length,
      sent: inWeek.filter((r) => sent.has(r.id)).length,
    };
  });

  const channels = new Map<string, { total: number; sent: number; replied: number }>();
  for (const record of records) {
    const channel = record.drafts.at(-1)?.channel ?? record.job.channel;
    const row = channels.get(channel) ?? { total: 0, sent: 0, replied: 0 };
    row.total++;
    if (sent.has(record.id)) row.sent++;
    if (replied.has(record.id)) row.replied++;
    channels.set(channel, row);
  }

  const drafts = records.flatMap((r) => r.drafts);
  return {
    totals: {
      applications: records.length,
      sent: sent.size,
      replied: replied.size,
      interviews: interviews.size,
      offers: offers.size,
      replyRate: rate(replied.size, sent.size),
      interviewRate: rate(interviews.size, sent.size),
      drafts: drafts.length,
      averageFit: average(drafts.map((d) => d.content.fit_score)),
      costThisMonth,
    },
    perWeek,
    byChannel: [...channels.entries()]
      .map(([channel, row]) => ({ channel, ...row, replyRate: rate(row.replied, row.sent) }))
      .sort((a, b) => b.total - a.total),
  };
}

function average(values: (number | null)[]): number | null {
  const numbers = values.filter((v): v is number => typeof v === "number");
  return numbers.length ? Math.round(numbers.reduce((a, b) => a + b, 0) / numbers.length) : null;
}
