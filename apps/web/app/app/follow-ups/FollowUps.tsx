"use client";

import { AlarmClockOff, BellRing, Check, MessageSquarePlus } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Button } from "@applyvue/ui/Button";
import { cx } from "@applyvue/ui/cx";
import { StateMessage } from "@applyvue/ui/feedback";
import { rise } from "@applyvue/ui/motion";
import { useToast } from "@applyvue/ui/toast";
import { useStageChange } from "@/components/useStageChange";
import { snoozeFollowup } from "@/lib/app/actions";
import { markFollowupSent, requestFollowupDraft } from "@/lib/app/followups";
import type { AppSummary } from "@/lib/data/applications";
import { relativeDay, shortDate } from "@/lib/format";

const DAY = 24 * 60 * 60 * 1000;

function group(dueAt: string, now: number): "due" | "soon" | "later" {
  const due = new Date(dueAt).getTime();
  // Anything due before the end of today is due now.
  if (due <= new Date(now).setHours(23, 59, 59, 999)) return "due";
  return due - now < 3 * DAY ? "soon" : "later";
}

const GROUPS = [
  { key: "due", title: "Due now", tone: "text-accent" },
  { key: "soon", title: "Next few days", tone: "text-text" },
  { key: "later", title: "Later", tone: "text-muted" },
] as const;

export function FollowUps({ items: initial }: { items: AppSummary[] }) {
  const { items, change } = useStageChange(initial);
  // Lost ones drop off the list straight away.
  const waiting = items.filter((a) => a.stage === "sent" || a.stage === "viewed");
  if (waiting.length === 0) {
    return (
      <StateMessage icon={BellRing} title="Nothing is waiting for an answer">
        Mark a draft as sent and Applyvue reminds you to follow up if nobody replies.
      </StateMessage>
    );
  }
  const now = Date.now();
  return (
    <div className="flex max-w-3xl flex-col gap-8">
      {GROUPS.map(({ key, title, tone }) => {
        const list = waiting.filter(
          (a) => a.nextFollowup && group(a.nextFollowup.dueAt, now) === key,
        );
        if (list.length === 0) return null;
        return (
          <section key={key} aria-label={title}>
            <h2 className={cx("mb-2 flex items-center gap-2 text-small font-semibold", tone)}>
              {title}
              <span className="num rounded-input bg-surface-2 px-1.5 text-caption text-muted">
                {list.length}
              </span>
            </h2>
            <ul className="flex flex-col gap-2">
              <AnimatePresence initial={false}>
                {list.map((app, i) => (
                  <Row
                    key={app.id}
                    app={app}
                    index={i}
                    due={key === "due"}
                    onNoReply={() => {
                      change(app.id, "lost", "no_reply");
                    }}
                  />
                ))}
              </AnimatePresence>
            </ul>
          </section>
        );
      })}
    </div>
  );
}

function Row({
  app,
  index,
  due,
  onNoReply,
}: {
  app: AppSummary;
  index: number;
  due: boolean;
  onNoReply: () => void;
}) {
  const toast = useToast();
  const router = useRouter();
  const [snoozing, start] = useTransition();
  const next = app.nextFollowup;
  return (
    <motion.li
      layout
      variants={rise}
      initial="hidden"
      animate="show"
      exit={{ opacity: 0, height: 0 }}
      custom={index}
      className={cx(
        "flex flex-col gap-3 rounded-card border bg-surface p-4 sm:flex-row sm:items-center",
        due ? "border-accent/40" : "border-border",
      )}
    >
      <Link href={`/app/applications/${app.id}`} className="min-w-0 flex-1">
        <p className="truncate font-medium">{app.title}</p>
        <p className="truncate text-small text-muted">
          {app.subtitle}
          {app.sentAt ? ` · sent ${shortDate(app.sentAt)}` : ""}
        </p>
      </Link>
      <span className={cx("num text-small", due ? "font-medium text-accent" : "text-muted")}>
        {next ? `Follow-up ${String(next.sequence)} · ${relativeDay(next.dueAt)}` : "No reminder"}
      </span>
      <div className="flex flex-wrap gap-2">
        {next && due && (
          <Button
            variant="ghost"
            icon={MessageSquarePlus}
            disabled={snoozing}
            onClick={() => {
              start(async () => {
                const result = await requestFollowupDraft(app.id);
                if (result.ok) router.push(`/app/applications/${app.id}`);
                else toast(result.error);
              });
            }}
          >
            Draft follow-up
          </Button>
        )}
        {next && (
          <Button
            variant="ghost"
            icon={Check}
            disabled={snoozing}
            onClick={() => {
              start(async () => {
                const result = await markFollowupSent(next.id, app.id);
                toast(
                  result.ok ? `Follow-up ${String(next.sequence)} marked as sent` : result.error,
                );
              });
            }}
          >
            Sent it
          </Button>
        )}
        {next && (
          <Button
            variant="ghost"
            icon={AlarmClockOff}
            disabled={snoozing}
            onClick={() => {
              start(async () => {
                const result = await snoozeFollowup(next.id, app.id);
                toast(result.ok ? "Snoozed for 3 days" : result.error);
              });
            }}
          >
            Snooze 3 days
          </Button>
        )}
        <Button variant="ghost" onClick={onNoReply}>
          No reply
        </Button>
      </div>
    </motion.li>
  );
}
