import { useQuery } from "@tanstack/react-query";
import { CircleAlert } from "lucide-react";
import { animate, motion, useInView, useMotionValue, useTransform } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { Card } from "@applyvue/ui/Card";
import { rise } from "@applyvue/ui/motion";
import { Button } from "@applyvue/ui/Button";
import { Skeleton, StateMessage } from "@applyvue/ui/feedback";
import { api, type Stats as StatsData } from "../lib/api";
import { CHANNELS, percent, shortDate } from "../lib/format";

export function Stats() {
  const query = useQuery({ queryKey: ["stats"], queryFn: () => api<StatsData>("/stats") });
  if (query.isPending) {
    return (
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-24" />
        ))}
        <Skeleton className="h-64 sm:col-span-2 lg:col-span-4" />
      </div>
    );
  }
  if (query.isError) {
    return (
      <StateMessage
        icon={CircleAlert}
        tone="danger"
        title="Couldn't load stats"
        action={<Button onClick={() => void query.refetch()}>Try again</Button>}
      >
        {query.error.message}
      </StateMessage>
    );
  }
  const { totals, perWeek, byChannel } = query.data;
  const tiles = [
    { label: "Applications", value: totals.applications, format: whole },
    {
      label: "Reply rate",
      value: totals.replyRate ?? 0,
      format: (v: number) => percent(v),
      note: `${String(totals.replied)} of ${String(totals.sent)} sent`,
    },
    {
      label: "Interviews",
      value: totals.interviews,
      format: whole,
      note: `${percent(totals.interviewRate)} of sent`,
    },
    {
      label: "Average fit",
      value: totals.averageFit ?? 0,
      format: (v: number) => String(Math.round(v)),
      note: "out of 100",
    },
  ];

  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {tiles.map((tile, i) => (
          <motion.div
            key={tile.label}
            variants={rise}
            initial="hidden"
            animate="show"
            custom={i}
            className="rounded-card border border-border bg-surface p-4"
          >
            <p className="text-small text-muted">{tile.label}</p>
            <p className="num mt-1 text-[32px] leading-10 font-semibold tracking-tight">
              <CountUp value={tile.value} format={tile.format} />
            </p>
            {tile.note && <p className="text-caption text-muted">{tile.note}</p>}
          </motion.div>
        ))}
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <motion.div variants={rise} initial="hidden" animate="show" custom={4}>
          <Card title="Applications per week">
            <WeekBars weeks={perWeek} />
          </Card>
        </motion.div>
        <motion.div variants={rise} initial="hidden" animate="show" custom={5}>
          <Card title="From draft to offer">
            <Funnel
              steps={[
                ["Drafted", totals.applications],
                ["Sent", totals.sent],
                ["Replied", totals.replied],
                ["Interview", totals.interviews],
                ["Offer", totals.offers],
              ]}
            />
          </Card>
        </motion.div>
      </div>

      <motion.div variants={rise} initial="hidden" animate="show" custom={6}>
        <Card
          title="By platform"
          action={
            <span className="num text-caption text-muted">
              Model cost this month ${totals.costThisMonth.toFixed(2)}
            </span>
          }
        >
          <table className="w-full text-small">
            <thead>
              <tr className="text-left text-caption text-muted">
                <th className="pb-2 font-medium">Platform</th>
                <th className="pb-2 text-right font-medium">Drafted</th>
                <th className="pb-2 text-right font-medium">Sent</th>
                <th className="pb-2 text-right font-medium">Replied</th>
                <th className="w-2/5 pb-2 pl-6 font-medium">Reply rate</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {byChannel.map((row) => (
                <tr key={row.channel}>
                  <td className="py-2">{CHANNELS[row.channel] ?? row.channel}</td>
                  <td className="num py-2 text-right">{row.total}</td>
                  <td className="num py-2 text-right">{row.sent}</td>
                  <td className="num py-2 text-right">{row.replied}</td>
                  <td className="py-2 pl-6">
                    <div className="flex items-center gap-2">
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-surface-2">
                        <motion.div
                          className="h-full rounded-full bg-accent"
                          initial={{ width: 0 }}
                          whileInView={{ width: `${String((row.replyRate ?? 0) * 100)}%` }}
                          viewport={{ once: true }}
                          transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
                        />
                      </div>
                      <span className="num w-10 text-right text-muted">
                        {percent(row.replyRate)}
                      </span>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </motion.div>
    </div>
  );
}

const whole = (v: number) => String(Math.round(v));

function CountUp({ value, format }: { value: number; format: (v: number) => string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true });
  const count = useMotionValue(0);
  const text = useTransform(count, (v) => format(v));
  useEffect(() => {
    if (!inView) return;
    const controls = animate(count, value, { duration: 0.9, ease: [0.22, 1, 0.36, 1] });
    return () => {
      controls.stop();
    };
  }, [inView, value, count]);
  return <motion.span ref={ref}>{text}</motion.span>;
}

// Single series, so no legend: the card title names it. Hover shows the exact numbers.
function WeekBars({ weeks }: { weeks: StatsData["perWeek"] }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(4, ...weeks.map((w) => w.drafted));
  const ticks = [0, Math.round(max / 2), max];
  return (
    <div className="relative">
      <div className="flex h-48 gap-3">
        <div className="num flex flex-col justify-between pb-6 text-right text-caption text-muted">
          {[...ticks].reverse().map((t) => (
            <span key={t}>{t}</span>
          ))}
        </div>
        <div className="relative flex-1">
          <div
            className="absolute inset-x-0 top-0 bottom-6 flex flex-col justify-between"
            aria-hidden
          >
            {ticks.map((t) => (
              <div key={t} className="border-t border-border/60" />
            ))}
          </div>
          <div className="absolute inset-x-0 top-0 bottom-0 flex items-end gap-2">
            {weeks.map((w, i) => (
              <div
                key={w.week}
                className="relative flex h-full flex-1 flex-col justify-end"
                onMouseEnter={() => {
                  setHover(i);
                }}
                onMouseLeave={() => {
                  setHover(null);
                }}
              >
                <div className="flex flex-1 items-end justify-center pb-6">
                  <motion.div
                    className="w-full max-w-9 rounded-t-[4px] bg-accent"
                    style={{ opacity: hover === null || hover === i ? 1 : 0.45 }}
                    initial={{ height: 0 }}
                    animate={{ height: `${String((w.drafted / max) * 100)}%` }}
                    transition={{ delay: 0.2 + i * 0.05, duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
                  />
                </div>
                <span className="num absolute inset-x-0 bottom-0 text-center text-caption text-muted">
                  {shortDate(w.week)}
                </span>
                {hover === i && (
                  <div
                    role="tooltip"
                    className="pointer-events-none absolute bottom-[calc(100%-12px)] left-1/2 z-10 -translate-x-1/2 rounded-input border border-border bg-surface px-2.5 py-1.5 text-caption whitespace-nowrap shadow-lg shadow-black/20"
                  >
                    <p className="font-medium">Week of {shortDate(w.week)}</p>
                    <p className="num text-muted">
                      {w.drafted} drafted · {w.sent} sent
                    </p>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function Funnel({ steps }: { steps: [string, number][] }) {
  const top = Math.max(1, steps[0]?.[1] ?? 1);
  return (
    <ol className="flex flex-col gap-3">
      {steps.map(([label, value], i) => (
        <li key={label} className="grid grid-cols-[72px_1fr_32px] items-center gap-3 text-small">
          <span className="text-muted">{label}</span>
          <div className="h-6 overflow-hidden rounded-input bg-surface-2">
            <motion.div
              className="h-full rounded-input bg-accent"
              style={{ opacity: 1 - i * 0.12 }}
              initial={{ width: 0 }}
              animate={{ width: `${String((value / top) * 100)}%` }}
              transition={{ delay: 0.25 + i * 0.08, duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
            />
          </div>
          <span className="num text-right font-medium">{value}</span>
        </li>
      ))}
    </ol>
  );
}
