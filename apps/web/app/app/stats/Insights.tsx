import { Lightbulb } from "lucide-react";
import { Card } from "@applyvue/ui/Card";
import { cx } from "@applyvue/ui/cx";
import { MIN_SAMPLE, type Insights as Data, type Rate } from "@applyvue/core/insights";
import { percent } from "@/lib/format";

const share = (r: Rate) => (r.value === null ? "–" : percent(r.value));

/**
 * What tends to get answers: overall rates, time to reply, and the same rates by job type,
 * platform, budget and message length. Tips appear only when both sides of a comparison have
 * at least ten sent applications, and each says how many it is based on.
 */
export function Insights({ data }: { data: Data }) {
  if (data.sent === 0) return null;
  const tiles = [
    { label: "Viewed", rate: data.viewed, note: "proof page opened, or replied" },
    { label: "Replied", rate: data.replied, note: "ever, even if lost later" },
    { label: "Won", rate: data.won, note: "" },
  ];
  const noBudgets = data.breakdowns
    .find((b) => b.key === "budget")
    ?.groups.every((g) => g.label === "No budget");

  return (
    <section aria-labelledby="insights" className="flex flex-col gap-4">
      <h2 id="insights" className="text-body-lg font-semibold">
        Insights
      </h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {tiles.map((t) => (
          <div key={t.label} className="rounded-card border border-border bg-surface p-4">
            <p className="text-small text-muted">{t.label}</p>
            <p className="num mt-1 text-[28px] leading-9 font-semibold">{share(t.rate)}</p>
            <p className="text-caption text-muted">
              {t.rate.count} of {t.rate.n} sent{t.note ? ` · ${t.note}` : ""}
            </p>
          </div>
        ))}
        <div className="rounded-card border border-border bg-surface p-4">
          <p className="text-small text-muted">Time to reply</p>
          <p className="num mt-1 text-[28px] leading-9 font-semibold">
            {data.daysToReply.median === null ? "–" : days(data.daysToReply.median)}
          </p>
          <p className="text-caption text-muted">
            median over {data.daysToReply.n} {data.daysToReply.n === 1 ? "reply" : "replies"}
          </p>
        </div>
      </div>

      <Card title="Tips">
        {data.tips.length ? (
          <ul className="flex flex-col gap-3">
            {data.tips.map((tip) => (
              <li key={tip.text} className="flex gap-2.5 text-small">
                <Lightbulb size={16} className="mt-0.5 shrink-0 text-accent" aria-hidden />
                <span>
                  {tip.text}
                  <span className="mt-0.5 block text-caption text-muted">
                    Based on {tip.n.group} and {tip.n.rest} sent applications.
                  </span>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-small text-muted">
            Tips appear when a group and the rest each have at least {MIN_SAMPLE} sent applications
            and differ clearly. You have {data.sent} sent so far.
          </p>
        )}
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        {data.breakdowns.map((b) => (
          <Card key={b.key} title={b.title}>
            <table className="w-full text-small">
              <thead>
                <tr className="text-left text-caption text-muted">
                  <th className="pb-2 font-medium">
                    <span className="sr-only">{b.title}</span>
                  </th>
                  <th className="pb-2 text-right font-medium">Sent</th>
                  <th className="pb-2 text-right font-medium">Replied</th>
                  <th className="pb-2 text-right font-medium">Won</th>
                </tr>
              </thead>
              <tbody>
                {b.groups.map((g) => {
                  const few = g.sent < MIN_SAMPLE;
                  return (
                    <tr
                      key={g.label}
                      className={cx("border-t border-border", few && "text-muted")}
                      title={
                        few
                          ? `Fewer than ${String(MIN_SAMPLE)} sent: too few to compare`
                          : undefined
                      }
                    >
                      <td className="py-1.5">{g.label}</td>
                      <td className="num py-1.5 text-right">{g.sent}</td>
                      <td className="num py-1.5 text-right">
                        {share(g.replied)}{" "}
                        <span className="text-caption text-muted">({g.replied.count})</span>
                      </td>
                      <td className="num py-1.5 text-right">
                        {share(g.won)}{" "}
                        <span className="text-caption text-muted">({g.won.count})</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {b.key === "budget" && noBudgets && (
              <p className="mt-2 text-caption text-muted">
                No sent job has a budget yet. Jobs read before budgets were added, and posts that
                give no amount, count as No budget.
              </p>
            )}
          </Card>
        ))}
      </div>
      <p className="text-caption text-muted">
        Grey rows have fewer than {MIN_SAMPLE} sent: too few to compare. Rates count applications
        marked sent.
      </p>
    </section>
  );
}

function days(d: number): string {
  if (d < 1) return "< 1 day";
  const r = Math.round(d * 10) / 10;
  return `${String(r)} ${r === 1 ? "day" : "days"}`;
}
