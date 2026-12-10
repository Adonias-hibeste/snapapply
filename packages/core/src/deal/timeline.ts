import type { Deal, Milestone } from "./deal.js";

const DAY = 86_400_000;
export const addDays = (date: string, days: number): string =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);
export const daysBetween = (a: string, b: string): number =>
  Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY);

export interface Scheduled {
  id: string;
  start: string;
  /** Last working day of the milestone (start when it takes 0 days). */
  end: string;
  /** Last day of the client's review; the earliest a dependent can start is the day after. */
  reviewEnd: string;
}

export type TimelineProblem =
  { kind: "unknown_dependency"; id: string; dependsOn: string } | { kind: "cycle"; ids: string[] };

/**
 * Dates for every milestone: it starts on the project start, or the day after the latest
 * review window of what it depends on, plus its lag. A cycle or an unknown dependency gives no
 * dates, only the problem.
 */
export function schedule(deal: Pick<Deal, "milestones" | "startDate">): {
  dates: Map<string, Scheduled>;
  problems: TimelineProblem[];
} {
  const byId = new Map(deal.milestones.map((m) => [m.id, m]));
  const problems: TimelineProblem[] = [];
  for (const m of deal.milestones) {
    for (const d of m.dependsOn) {
      if (!byId.has(d)) problems.push({ kind: "unknown_dependency", id: m.id, dependsOn: d });
    }
  }
  const dates = new Map<string, Scheduled>();
  const visiting = new Set<string>();
  const visit = (m: Milestone, path: string[]): Scheduled | null => {
    const done = dates.get(m.id);
    if (done) return done;
    if (visiting.has(m.id)) {
      const ids = path.slice(path.indexOf(m.id));
      if (!problems.some((p) => p.kind === "cycle" && p.ids.includes(m.id))) {
        problems.push({ kind: "cycle", ids });
      }
      return null;
    }
    visiting.add(m.id);
    let earliest = deal.startDate;
    for (const d of m.dependsOn) {
      const dep = byId.get(d);
      if (!dep) continue;
      const s = visit(dep, [...path, m.id]);
      if (!s) {
        visiting.delete(m.id);
        return null;
      }
      const next = addDays(s.reviewEnd, 1);
      if (next > earliest) earliest = next;
    }
    visiting.delete(m.id);
    const start = addDays(earliest, m.lagDays);
    const end = addDays(start, Math.max(m.durationDays - 1, 0));
    const reviewEnd = addDays(end, m.reviewDays);
    const s = { id: m.id, start, end, reviewEnd };
    dates.set(m.id, s);
    return s;
  };
  for (const m of deal.milestones) visit(m, []);
  return { dates, problems };
}

/** The last day of the project: the latest milestone end (review included), or the start. */
export function projectEnd(dates: Map<string, Scheduled>, startDate: string): string {
  return [...dates.values()].reduce((max, s) => (s.reviewEnd > max ? s.reviewEnd : max), startDate);
}

/** Moves a milestone, and so everything after it, by some days (never before its earliest start). */
export function shiftMilestone(milestones: Milestone[], id: string, days: number): Milestone[] {
  return milestones.map((m) =>
    m.id === id ? { ...m, lagDays: Math.max(0, m.lagDays + days) } : m,
  );
}
