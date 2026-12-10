import "server-only";
import type { supabaseServer } from "../supabase/server";
import { listApplications } from "./applications";

type Db = Awaited<ReturnType<typeof supabaseServer>>;

const SENT = new Set(["sent", "viewed", "replied", "interview", "won", "lost"]);
const REPLIED = new Set(["replied", "interview", "won"]);
const INTERVIEW = new Set(["interview", "won"]);

export interface Stats {
  totals: {
    applications: number;
    sent: number;
    replied: number;
    interviews: number;
    won: number;
    replyRate: number | null;
    interviewRate: number | null;
    averageFit: number | null;
    costThisMonthUsd: number;
  };
  perWeek: { week: string; drafted: number; sent: number }[];
  byChannel: {
    channel: string;
    total: number;
    sent: number;
    replied: number;
    replyRate: number | null;
  }[];
}

const rate = (part: number, whole: number) => (whole === 0 ? null : part / whole);

// Monday of the week, as YYYY-MM-DD.
function weekOf(iso: string): string {
  const d = new Date(iso);
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

export async function getStats(db: Db, now = new Date()): Promise<Stats> {
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
  const [apps, runs] = await Promise.all([
    listApplications(db),
    db.from("ai_runs").select("cost_micro_usd").gte("created_at", monthStart),
  ]);
  if (runs.error) throw new Error(`ai_runs: ${runs.error.code}`);

  // A lost application that was replied to still counts as replied, via its history; the
  // summary only has the stage, so lost ones count as sent but not replied.
  const sent = apps.filter((a) => SENT.has(a.stage) || a.sentAt).length;
  const replied = apps.filter((a) => REPLIED.has(a.stage)).length;
  const interviews = apps.filter((a) => INTERVIEW.has(a.stage)).length;
  const fits = apps.map((a) => a.fitScore).filter((s): s is number => s !== null);

  const weeks = new Map<string, { drafted: number; sent: number }>();
  for (let i = 7; i >= 0; i--) {
    weeks.set(weekOf(new Date(now.getTime() - i * 7 * 86_400_000).toISOString()), {
      drafted: 0,
      sent: 0,
    });
  }
  for (const a of apps) {
    const created = weeks.get(weekOf(a.createdAt));
    if (created) created.drafted += 1;
    if (a.sentAt) {
      const w = weeks.get(weekOf(a.sentAt));
      if (w) w.sent += 1;
    }
  }

  const channels = new Map<string, { total: number; sent: number; replied: number }>();
  for (const a of apps) {
    const c = channels.get(a.channel) ?? { total: 0, sent: 0, replied: 0 };
    c.total += 1;
    if (SENT.has(a.stage) || a.sentAt) c.sent += 1;
    if (REPLIED.has(a.stage)) c.replied += 1;
    channels.set(a.channel, c);
  }

  return {
    totals: {
      applications: apps.length,
      sent,
      replied,
      interviews,
      won: apps.filter((a) => a.stage === "won").length,
      replyRate: rate(replied, sent),
      interviewRate: rate(interviews, sent),
      averageFit: fits.length ? fits.reduce((s, v) => s + v, 0) / fits.length : null,
      costThisMonthUsd: runs.data.reduce((s, r) => s + r.cost_micro_usd, 0) / 1_000_000,
    },
    perWeek: [...weeks].map(([week, v]) => ({ week, ...v })),
    byChannel: [...channels]
      .map(([channel, v]) => ({ channel, ...v, replyRate: rate(v.replied, v.sent) }))
      .sort((a, b) => b.total - a.total),
  };
}
