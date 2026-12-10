import { useQuery } from "@tanstack/react-query";
import { AlarmClockOff, BellRing, CircleAlert, MessageSquareReply } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { Link } from "wouter";
import { cx } from "@applyvue/ui/cx";
import { rise } from "@applyvue/ui/motion";
import { Button } from "@applyvue/ui/Button";
import { Skeleton, StateMessage } from "@applyvue/ui/feedback";
import { api, type Application } from "../lib/api";
import { appSubtitle, appTitle, relativeDay, shortDate } from "../lib/format";
import { useFollowUpActions, useSetStatus } from "../lib/queries";

const DAY = 24 * 60 * 60 * 1000;

function group(app: Application, now: number): "due" | "soon" | "later" {
  if (!app.followupDueAt) return "later";
  const due = new Date(app.followupDueAt).getTime();
  // Anything due before the end of today is due now.
  const endOfToday = new Date(now).setHours(23, 59, 59, 999);
  if (due <= endOfToday) return "due";
  return due - now < 3 * DAY ? "soon" : "later";
}

const GROUPS = [
  { key: "due", title: "Due now", tone: "text-accent" },
  { key: "soon", title: "Next few days", tone: "text-text" },
  { key: "later", title: "Later", tone: "text-muted" },
] as const;

export function FollowUps() {
  const query = useQuery({
    queryKey: ["follow-ups"],
    queryFn: () => api<{ followUps: Application[] }>("/follow-ups"),
  });

  if (query.isPending) {
    return (
      <div className="flex flex-col gap-2">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-20 w-full" />
        ))}
      </div>
    );
  }
  if (query.isError) {
    return (
      <StateMessage
        icon={CircleAlert}
        tone="danger"
        title="Couldn't load follow-ups"
        action={<Button onClick={() => void query.refetch()}>Try again</Button>}
      >
        {query.error.message}
      </StateMessage>
    );
  }
  const items = query.data.followUps;
  if (items.length === 0) {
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
        const list = items
          .filter((a) => group(a, now) === key)
          .sort((a, b) => (a.followupDueAt ?? "~").localeCompare(b.followupDueAt ?? "~"));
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
                  <Row key={app.id} app={app} index={i} due={key === "due"} />
                ))}
              </AnimatePresence>
            </ul>
          </section>
        );
      })}
    </div>
  );
}

function Row({ app, index, due }: { app: Application; index: number; due: boolean }) {
  const { draft, snooze } = useFollowUpActions();
  const setStatus = useSetStatus();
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
      <Link href={`/applications/${app.id}`} className="min-w-0 flex-1 hover:underline-offset-2">
        <p className="truncate font-medium">{appTitle(app)}</p>
        <p className="truncate text-small text-muted">
          {appSubtitle(app)}
          {app.sentAt ? ` · sent ${shortDate(app.sentAt)}` : ""}
        </p>
      </Link>
      <span className={cx("num text-small", due ? "font-medium text-accent" : "text-muted")}>
        {app.followupDueAt ? relativeDay(app.followupDueAt) : "No reminder"}
      </span>
      <div className="flex gap-2">
        <Button
          variant={due ? "primary" : "secondary"}
          icon={MessageSquareReply}
          disabled={draft.isPending}
          onClick={() => {
            draft.mutate(app.id);
          }}
        >
          Draft follow-up
        </Button>
        <Button
          variant="ghost"
          icon={AlarmClockOff}
          aria-label="Snooze 3 days"
          title="Snooze 3 days"
          disabled={snooze.isPending}
          onClick={() => {
            snooze.mutate(app.id);
          }}
        />
        <Button
          variant="ghost"
          title="Mark no reply"
          onClick={() => {
            setStatus.mutate({ id: app.id, status: "no_reply" });
          }}
        >
          No reply
        </Button>
      </div>
    </motion.li>
  );
}
