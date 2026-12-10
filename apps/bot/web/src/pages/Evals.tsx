import { useQuery } from "@tanstack/react-query";
import { ArrowRight, CircleAlert, Gauge } from "lucide-react";
import { motion } from "motion/react";
import { Card } from "@applyvue/ui/Card";
import { cx } from "@applyvue/ui/cx";
import { rise } from "@applyvue/ui/motion";
import { Button } from "@applyvue/ui/Button";
import { Skeleton, StateMessage } from "@applyvue/ui/feedback";
import { api, ApiError, type Evals as EvalsData } from "../lib/api";

export function Evals() {
  const query = useQuery({ queryKey: ["evals"], queryFn: () => api<EvalsData>("/evals") });
  if (query.isPending) return <Skeleton className="h-96 w-full" />;
  if (query.isError) {
    const missing = query.error instanceof ApiError && query.error.status === 404;
    return (
      <StateMessage
        icon={missing ? Gauge : CircleAlert}
        tone={missing ? "neutral" : "danger"}
        title={missing ? "No evaluation runs yet" : "Couldn't load evaluations"}
        action={<Button onClick={() => void query.refetch()}>Try again</Button>}
      >
        {query.error.message}
      </StateMessage>
    );
  }
  const e = query.data;
  const truth = e.truthReview.rows[0];
  const extract = e.extraction.rows[0];
  const headline = [
    {
      label: "False claims caught",
      value: truth ? `${String(truth.caught)}/${String(truth.claims)}` : "–",
      note: "by the truth review",
    },
    {
      label: "Fields read correctly",
      value: extract ? `${(extract.accuracy * 100).toFixed(1)}%` : "–",
      note: "text and screenshots",
    },
    {
      label: "Post to checked draft",
      value: `${String(e.endToEnd.medianSeconds)} s`,
      note: "median",
    },
    {
      label: "Whole run",
      value: `$${e.endToEnd.costUsd.toFixed(2)}`,
      note: `${String(e.endToEnd.posts)} posts`,
    },
  ];

  return (
    <div className="flex flex-col gap-5">
      <p className="max-w-2xl text-small text-muted">
        {e.note} Model: <span className="font-mono text-caption">{e.model}</span>. Last run{" "}
        {e.updated}.
      </p>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {headline.map((h, i) => (
          <motion.div
            key={h.label}
            variants={rise}
            initial="hidden"
            animate="show"
            custom={i}
            className="rounded-card border border-border bg-surface p-4"
          >
            <p className="text-small text-muted">{h.label}</p>
            <p className="num mt-1 text-[28px] leading-9 font-semibold tracking-tight">{h.value}</p>
            <p className="text-caption text-muted">{h.note}</p>
          </motion.div>
        ))}
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <motion.div variants={rise} initial="hidden" animate="show" custom={4}>
          <Card title="End to end, per check">
            <ul className="flex flex-col gap-3">
              {e.endToEnd.measures.map((m, i) => {
                const share = m.total ? m.passed / m.total : 0;
                return (
                  <li key={m.name} className="text-small">
                    <div className="mb-1 flex justify-between gap-3">
                      <span>{m.name}</span>
                      <span className="num text-muted">
                        {m.passed}/{m.total}
                      </span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-surface-2">
                      <motion.div
                        className={cx(
                          "h-full rounded-full",
                          share === 1 ? "bg-success" : "bg-accent",
                        )}
                        initial={{ width: 0 }}
                        animate={{ width: `${String(share * 100)}%` }}
                        transition={{
                          delay: 0.3 + i * 0.06,
                          duration: 0.6,
                          ease: [0.22, 1, 0.36, 1],
                        }}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          </Card>
        </motion.div>

        <motion.div
          variants={rise}
          initial="hidden"
          animate="show"
          custom={5}
          className="flex flex-col gap-5"
        >
          <Card title="Truth review">
            <p className="mb-3 text-small text-muted">{e.truthReview.description}</p>
            <table className="w-full text-small">
              <thead>
                <tr className="text-left text-caption text-muted">
                  <th className="pb-2 font-medium">Setting</th>
                  <th className="pb-2 text-right font-medium">Caught</th>
                  <th className="pb-2 text-right font-medium">False alarms</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {e.truthReview.rows.map((r) => (
                  <tr key={r.setting}>
                    <td className="py-2">{r.setting}</td>
                    <td className="num py-2 text-right">
                      {r.caught}/{r.claims}
                    </td>
                    <td className="num py-2 text-right">
                      {r.falseAlarms}/{r.trueStatements}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
          <Card title="Reading posts">
            <p className="mb-3 text-small text-muted">{e.extraction.description}</p>
            <table className="w-full text-small">
              <thead>
                <tr className="text-left text-caption text-muted">
                  <th className="pb-2 font-medium">Setting</th>
                  <th className="pb-2 text-right font-medium">Correct</th>
                  <th className="pb-2 text-right font-medium">Median</th>
                  <th className="pb-2 text-right font-medium">Per post</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {e.extraction.rows.map((r) => (
                  <tr key={r.setting}>
                    <td className="py-2">{r.setting}</td>
                    <td className="num py-2 text-right">{(r.accuracy * 100).toFixed(1)}%</td>
                    <td className="num py-2 text-right">{r.medianSeconds} s</td>
                    <td className="num py-2 text-right">${r.costPerPost.toFixed(4)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </motion.div>
      </div>

      <motion.div variants={rise} initial="hidden" animate="show" custom={6}>
        <Card title="What the evaluations changed">
          <ul className="flex flex-col divide-y divide-border">
            {e.changes.map((c) => (
              <li
                key={c.observed}
                className="grid gap-1 py-3 text-small first:pt-0 last:pb-0 sm:grid-cols-[1fr_20px_1fr] sm:gap-3"
              >
                <span className="text-muted">{c.observed}</span>
                <ArrowRight size={16} className="hidden text-accent sm:block" aria-hidden />
                <span>{c.change}</span>
              </li>
            ))}
          </ul>
        </Card>
      </motion.div>
    </div>
  );
}
