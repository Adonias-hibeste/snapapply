// AI speed per task from ai_runs, for the latency dashboard (M3 step 6).

export interface RunRow {
  task: string;
  first_token_ms: number | null;
  latency_ms: number;
  status: string;
  cost_micro_usd: number;
}

export interface TaskLatency {
  task: string;
  runs: number;
  failed: number;
  cancelled: number;
  firstP50: number | null;
  firstP95: number | null;
  totalP50: number | null;
  totalP95: number | null;
  costUsd: number;
  /** Against the M3 targets, for tasks that have one; null without enough runs. */
  meetsTarget: boolean | null;
}

/** The M3 exit targets: first words under 700 ms and a paragraph under 2 s, both at p50. */
export const TARGETS: Partial<Record<string, { firstMs: number; totalMs: number }>> = {
  quick_edit: { firstMs: 700, totalMs: 2000 },
};
/** Fewer finished runs than this say nothing yet. */
export const MIN_RUNS = 5;

/** Nearest-rank percentile; null for no values. */
export function percentile(values: number[], p: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)] ?? null;
}

/** One row per task, slowest p50 first. Only finished runs count towards speed. */
export function latencyByTask(rows: RunRow[]): TaskLatency[] {
  const tasks = new Map<string, RunRow[]>();
  for (const r of rows) tasks.set(r.task, [...(tasks.get(r.task) ?? []), r]);
  return [...tasks.entries()]
    .map(([task, list]) => {
      const ok = list.filter((r) => r.status === "ok");
      const first = ok.flatMap((r) => (r.first_token_ms === null ? [] : [r.first_token_ms]));
      const total = ok.map((r) => r.latency_ms);
      const target = TARGETS[task];
      const firstP50 = percentile(first, 50);
      const totalP50 = percentile(total, 50);
      return {
        task,
        runs: list.length,
        failed: list.filter((r) => r.status === "error").length,
        cancelled: list.filter((r) => r.status === "cancelled").length,
        firstP50,
        firstP95: percentile(first, 95),
        totalP50,
        totalP95: percentile(total, 95),
        costUsd: list.reduce((n, r) => n + r.cost_micro_usd, 0) / 1_000_000,
        meetsTarget:
          !target || ok.length < MIN_RUNS
            ? null
            : (firstP50 ?? Infinity) < target.firstMs && (totalP50 ?? Infinity) < target.totalMs,
      };
    })
    .sort((a, b) => (b.totalP50 ?? 0) - (a.totalP50 ?? 0));
}
