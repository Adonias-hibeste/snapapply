import { Card } from "@applyvue/ui/Card";
import { cx } from "@applyvue/ui/cx";
import { MIN_RUNS, TARGETS, type TaskLatency } from "@applyvue/core/latency";
import { LATENCY_DAYS } from "@/lib/data/latency";

const TASKS: Record<string, string> = {
  quick_edit: "Quick edits",
  draft: "Proposals",
  extract: "Reading jobs",
  fit: "Fit scores",
  voice: "Voice profile",
  read_source: "Library import",
};

const ms = (v: number | null) =>
  v === null ? "–" : v < 1000 ? `${String(v)} ms` : `${(v / 1000).toFixed(1)} s`;

/** How fast the AI answers, per task, measured from every run (ai_runs). */
export function AiSpeed({ rows }: { rows: TaskLatency[] }) {
  return (
    <Card
      title="AI speed"
      action={<span className="text-caption text-muted">Last {LATENCY_DAYS} days</span>}
    >
      {rows.length === 0 ? (
        <p className="text-small text-muted">No AI runs yet.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-small">
            <thead>
              <tr className="text-left text-caption text-muted">
                <th className="pb-2 font-medium">Task</th>
                <th className="pb-2 text-right font-medium">Runs</th>
                <th className="pb-2 text-right font-medium">First words p50 / p95</th>
                <th className="pb-2 text-right font-medium">Done p50 / p95</th>
                <th className="pb-2 text-right font-medium">Failed</th>
                <th className="pb-2 text-right font-medium">Cost</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map((r) => {
                const target = TARGETS[r.task];
                return (
                  <tr key={r.task}>
                    <td className="py-2">
                      {TASKS[r.task] ?? r.task}
                      {target && (
                        <span
                          className={cx(
                            "ml-2 rounded-full px-1.5 py-0.5 text-caption",
                            r.meetsTarget === true && "bg-success/15 text-success",
                            r.meetsTarget === false && "bg-warning/15 text-warning",
                            r.meetsTarget === null && "bg-surface-2 text-muted",
                          )}
                          title={`Target at p50: first words under ${ms(target.firstMs)}, done under ${ms(target.totalMs)}`}
                        >
                          {r.meetsTarget === null
                            ? `Target after ${String(MIN_RUNS)} runs`
                            : r.meetsTarget
                              ? "On target"
                              : "Slower than target"}
                        </span>
                      )}
                    </td>
                    <td className="num py-2 text-right">{r.runs}</td>
                    <td className="num py-2 text-right">
                      {ms(r.firstP50)} / {ms(r.firstP95)}
                    </td>
                    <td className="num py-2 text-right">
                      {ms(r.totalP50)} / {ms(r.totalP95)}
                    </td>
                    <td className="num py-2 text-right">
                      {r.failed}
                      {r.cancelled ? ` (+${String(r.cancelled)} stopped)` : ""}
                    </td>
                    <td className="num py-2 text-right">${r.costUsd.toFixed(3)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
