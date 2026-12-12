import { Card } from "@applyvue/ui/Card";
import { Billing } from "./Billing";
import {
  METRIC_LABELS,
  PRO_PRICE,
  resetDay,
  USAGE_METRICS,
  usedOf,
  type Usage,
} from "@applyvue/core/plans";

const limitText = (n: number | null) => (n === null ? "No limit" : n.toLocaleString("en"));

/** This month's use against the plan's limits, and what Pro adds (M6 step 1). */
export function PlanCard({ usage, billingReady }: { usage: Usage; billingReady: boolean }) {
  const pro = usage.plan === "pro";
  return (
    <Card title="Plan and usage">
      <div className="flex flex-col gap-4 text-small">
        <p className="text-muted">
          You're on <span className="font-medium text-text">{pro ? "Pro" : "Free"}</span>. Use
          starts again on {resetDay()}.
        </p>
        <ul className="flex flex-col gap-3">
          {USAGE_METRICS.map((m) => {
            const { used, limit } = usage.metrics[m];
            const share = limit ? Math.min(used / limit, 1) : 0;
            const full = limit !== null && used >= limit;
            return (
              <li key={m} className="flex flex-col gap-1">
                <div className="flex justify-between gap-2">
                  <span>{METRIC_LABELS[m]}</span>
                  <span className={full ? "font-medium text-danger" : "text-muted"}>
                    {usedOf(used, limit)}
                  </span>
                </div>
                {limit !== null && (
                  <div
                    role="meter"
                    aria-label={`${METRIC_LABELS[m]} used`}
                    aria-valuemin={0}
                    aria-valuemax={limit}
                    aria-valuenow={used}
                    className="h-1.5 overflow-hidden rounded-full bg-surface-2"
                  >
                    <div
                      className={full ? "h-full bg-danger" : "h-full bg-accent"}
                      style={{ width: `${String(Math.round(share * 100))}%` }}
                    />
                  </div>
                )}
              </li>
            );
          })}
          <li className="flex justify-between gap-2">
            <span>Contracts signed online</span>
            <span className="text-muted">{usage.esign ? "Included" : "Pro"}</span>
          </li>
        </ul>

        {!pro && (
          <div className="flex flex-col gap-2 rounded-card border border-border p-3">
            <p className="font-medium">
              Pro, ${String(PRO_PRICE.monthly)} a month or ${String(PRO_PRICE.yearly)} a year
            </p>
            <table className="w-full text-left">
              <thead className="text-caption text-muted">
                <tr>
                  <th className="font-normal">Each month</th>
                  <th className="font-normal">Free</th>
                  <th className="font-normal">Pro</th>
                </tr>
              </thead>
              <tbody>
                {USAGE_METRICS.map((m) => (
                  <tr key={m}>
                    <td>{METRIC_LABELS[m]}</td>
                    <td>{limitText(usage.plans.free[m])}</td>
                    <td>{limitText(usage.plans.pro[m])}</td>
                  </tr>
                ))}
                <tr>
                  <td>Contracts signed online</td>
                  <td>No</td>
                  <td>Yes</td>
                </tr>
              </tbody>
            </table>
            <p className="text-caption text-muted">
              Paid through Paddle, who handle tax and receipts. Cancel any time. Pro's numbers are
              fair-use limits.
            </p>
            <Billing usage={usage} ready={billingReady} />
          </div>
        )}
        {pro && <Billing usage={usage} ready={billingReady} />}
      </div>
    </Card>
  );
}
