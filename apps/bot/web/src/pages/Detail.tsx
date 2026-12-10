import {
  ArrowLeft,
  CircleAlert,
  CircleCheck,
  CircleDashed,
  CircleX,
  EyeOff,
  Mail,
  MessageSquareReply,
  Send,
  Sparkles,
  Wrench,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import { Link } from "wouter";
import { Card } from "@applyvue/ui/Card";
import { AppCopyButton } from "../components/AppCopyButton";
import { cx } from "@applyvue/ui/cx";
import { FitRing } from "@applyvue/ui/FitRing";
import { rise } from "@applyvue/ui/motion";
import { StatusMenu } from "../components/status";
import { Button } from "@applyvue/ui/Button";
import { Skeleton, StateMessage } from "@applyvue/ui/feedback";
import type { ApplicationDetail, CheckState, Version } from "../lib/api";
import { appSubtitle, appTitle, longDate, relativeDay } from "../lib/format";
import { useApplication, useFollowUpActions, useSetStatus } from "../lib/queries";

export function Detail({ id }: { id: string }) {
  const query = useApplication(id);

  return (
    <div className="flex flex-col gap-5 pt-6 lg:pt-10">
      <Link
        href="/"
        className="inline-flex w-fit items-center gap-1.5 text-small text-muted hover:text-text"
      >
        <ArrowLeft size={16} strokeWidth={1.75} aria-hidden />
        Applications
      </Link>
      {query.isPending ? (
        <div className="space-y-4">
          <Skeleton className="h-8 w-2/3" />
          <Skeleton className="h-4 w-1/3" />
          <Skeleton className="h-64 w-full" />
        </div>
      ) : query.isError ? (
        <StateMessage
          icon={CircleAlert}
          tone="danger"
          title="Couldn't open this application"
          action={<Button onClick={() => void query.refetch()}>Try again</Button>}
        >
          {query.error.message}
        </StateMessage>
      ) : (
        <Loaded app={query.data} />
      )}
    </div>
  );
}

function Loaded({ app }: { app: ApplicationDetail }) {
  const setStatus = useSetStatus();
  const { draft } = useFollowUpActions();
  const count = app.versions.length;
  const [selected, setSelected] = useState(count - 1);
  // A new version (an edit or a follow-up) opens as soon as it arrives.
  useEffect(() => {
    setSelected(count - 1);
  }, [count]);
  const version = app.versions[Math.min(selected, app.versions.length - 1)];
  const fit = app.versions.find((v) => v.fitScore !== null);

  return (
    <>
      <motion.header
        variants={rise}
        initial="hidden"
        animate="show"
        className="flex flex-col gap-4 sm:flex-row sm:items-start"
      >
        <div className="min-w-0 flex-1">
          <h1 className="text-title font-semibold text-balance lg:text-display">{appTitle(app)}</h1>
          <p className="mt-1 text-body text-muted">
            {appSubtitle(app)}
            {app.contact && app.kind === "application" ? ` · ${app.contact}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StatusMenu
            status={app.status}
            onChange={(status) => {
              setStatus.mutate({ id: app.id, status });
            }}
          />
          {app.status === "drafted" && (
            <Button
              variant="primary"
              icon={Send}
              onClick={() => {
                setStatus.mutate({ id: app.id, status: "sent" });
              }}
            >
              Mark as sent
            </Button>
          )}
          {app.status === "sent" && (
            <Button
              icon={MessageSquareReply}
              disabled={draft.isPending}
              onClick={() => {
                draft.mutate(app.id);
              }}
            >
              Draft follow-up
            </Button>
          )}
        </div>
      </motion.header>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="flex min-w-0 flex-col gap-5">
          {app.request && (
            <motion.p
              variants={rise}
              initial="hidden"
              animate="show"
              custom={1}
              className="rounded-card border border-border bg-surface-2/50 px-4 py-3 text-small"
            >
              <span className="text-muted">You asked: </span>
              {app.request}
            </motion.p>
          )}
          {version && (
            <motion.div variants={rise} initial="hidden" animate="show" custom={2}>
              <MessageCard
                versions={app.versions}
                selected={selected}
                onSelect={setSelected}
                version={version}
              />
            </motion.div>
          )}
          {version && version.gaps.length + version.unresolved.length > 0 && (
            <motion.div variants={rise} initial="hidden" animate="show" custom={3}>
              <Card
                title="Only for you"
                action={<EyeOff size={14} className="text-muted" aria-label="Never in the draft" />}
              >
                <ul className="flex flex-col gap-2 text-small">
                  {[...version.gaps, ...version.unresolved].map((gap) => (
                    <li key={gap} className="flex gap-2">
                      <CircleAlert
                        size={16}
                        strokeWidth={1.75}
                        className="mt-0.5 shrink-0 text-warning"
                        aria-hidden
                      />
                      {gap}
                    </li>
                  ))}
                </ul>
              </Card>
            </motion.div>
          )}
        </div>

        <aside className="flex flex-col gap-5">
          {fit?.fitScore != null && (
            <motion.div variants={rise} initial="hidden" animate="show" custom={2}>
              <Card title="Fit">
                <div className="flex items-center gap-4">
                  <FitRing score={fit.fitScore} size={64} />
                  <ul className="flex min-w-0 flex-col gap-1 text-small">
                    {fit.fitReasons.map((reason) => (
                      <li key={reason} className="flex gap-1.5">
                        <span
                          className={cx(
                            "num font-semibold",
                            reason.startsWith("-") ? "text-muted" : "text-success",
                          )}
                          aria-hidden
                        >
                          {reason.startsWith("-") ? "–" : "+"}
                        </span>
                        <span className={reason.startsWith("-") ? "text-muted" : ""}>
                          {reason.replace(/^[+-]\s*/, "")}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              </Card>
            </motion.div>
          )}
          {version && version.quality.length > 0 && (
            <motion.div variants={rise} initial="hidden" animate="show" custom={3}>
              <Quality checks={version.quality} />
            </motion.div>
          )}
          <motion.div variants={rise} initial="hidden" animate="show" custom={4}>
            <Details app={app} />
          </motion.div>
          <motion.div variants={rise} initial="hidden" animate="show" custom={5}>
            <Timeline items={app.timeline} />
          </motion.div>
        </aside>
      </div>
    </>
  );
}

const KIND_LABELS: Record<Version["kind"], string> = {
  application: "Application",
  followup: "Follow-up",
  reply: "Reply",
  general: "Message",
};

function MessageCard({
  versions,
  selected,
  onSelect,
  version,
}: {
  versions: Version[];
  selected: number;
  onSelect: (i: number) => void;
  version: Version;
}) {
  const full = [version.subject ? `Subject: ${version.subject}` : null, version.body]
    .filter(Boolean)
    .join("\n\n");
  return (
    <section className="overflow-hidden rounded-card border border-border bg-surface">
      <header className="flex flex-wrap items-center gap-2 border-b border-border px-3 py-2">
        <div role="tablist" aria-label="Versions" className="flex flex-wrap gap-1">
          {versions.map((v, i) => (
            <button
              key={v.number}
              type="button"
              role="tab"
              aria-selected={i === selected}
              onClick={() => {
                onSelect(i);
              }}
              className={cx(
                "relative h-8 rounded-input px-2.5 text-small font-medium transition-colors",
                i === selected ? "text-text" : "text-muted hover:text-text",
              )}
            >
              {i === selected && (
                <motion.span
                  layoutId="version-pill"
                  className="absolute inset-0 rounded-input bg-surface-2"
                  transition={{ type: "spring", stiffness: 500, damping: 38 }}
                />
              )}
              <span className="relative">
                {v.kind === "application" || v.kind === "general"
                  ? `v${String(v.number)}`
                  : KIND_LABELS[v.kind]}
              </span>
            </button>
          ))}
        </div>
        <span className="ml-auto text-caption text-muted">{version.label}</span>
        <AppCopyButton text={full} />
      </header>
      <AnimatePresence mode="wait">
        <motion.div
          key={version.number}
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.18 }}
          className="px-5 py-5"
        >
          {version.instruction && (
            <p className="mb-4 flex items-center gap-2 text-caption text-muted">
              <Wrench size={12} aria-hidden />
              Edited: “{version.instruction}”
            </p>
          )}
          {version.subject && (
            <p className="mb-4 flex items-center gap-2 border-b border-border pb-4 text-body">
              <Mail size={14} className="text-muted" aria-hidden />
              <span className="text-muted">Subject</span>
              <span className="font-medium">{version.subject}</span>
            </p>
          )}
          <p className="text-[15px] leading-7 whitespace-pre-wrap">{version.body}</p>
          {version.answers.length > 0 && (
            <dl className="mt-5 flex flex-col gap-3 border-t border-border pt-4">
              {version.answers.map((a) => (
                <div key={a.question}>
                  <dt className="text-small font-medium">{a.question}</dt>
                  <dd className="text-small text-muted">{a.answer}</dd>
                </div>
              ))}
            </dl>
          )}
          <p className="num mt-5 text-caption text-muted">
            {version.body.trim().split(/\s+/).length} words
            {version.createdAt ? ` · ${longDate(version.createdAt)}` : ""}
          </p>
        </motion.div>
      </AnimatePresence>
    </section>
  );
}

const CHECK_ICONS: Record<CheckState, { icon: typeof CircleCheck; tone: string; label: string }> = {
  passed: { icon: CircleCheck, tone: "text-success", label: "Passed" },
  fixed: { icon: Sparkles, tone: "text-accent", label: "Fixed in a rewrite" },
  failed: { icon: CircleX, tone: "text-danger", label: "Still failing" },
  "not run": { icon: CircleDashed, tone: "text-muted", label: "Not run" },
};

function Quality({ checks }: { checks: { name: string; state: CheckState }[] }) {
  const passed = checks.filter((c) => c.state === "passed" || c.state === "fixed").length;
  return (
    <Card
      title="Quality checks"
      action={
        <span className="num text-caption text-muted">
          {passed}/{checks.length}
        </span>
      }
    >
      <ul className="flex flex-col gap-2">
        {checks.map((check, i) => {
          const { icon: Icon, tone, label } = CHECK_ICONS[check.state];
          return (
            <motion.li
              key={check.name}
              initial={{ opacity: 0, x: -4 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.25 + i * 0.07 }}
              className="flex items-center gap-2 text-small"
            >
              <Icon size={16} strokeWidth={1.75} className={tone} aria-hidden />
              <span className="flex-1">{check.name}</span>
              <span className="text-caption text-muted">{label}</span>
            </motion.li>
          );
        })}
      </ul>
    </Card>
  );
}

function Details({ app }: { app: ApplicationDetail }) {
  const d = app.details;
  const rows: [string, string | null][] = [
    ["Contact", app.contact],
    ["Email", d.email],
    ["Deadline", d.deadline],
    ["Link", d.link],
  ];
  return (
    <Card title="From the post">
      <dl className="flex flex-col gap-2 text-small">
        {rows
          .filter(([, v]) => v)
          .map(([k, v]) => (
            <div key={k} className="flex gap-3">
              <dt className="w-20 shrink-0 text-muted">{k}</dt>
              <dd className="min-w-0 break-words">{v}</dd>
            </div>
          ))}
        {d.codes.length > 0 && (
          <div className="flex gap-3">
            <dt className="w-20 shrink-0 text-muted">Code</dt>
            <dd className="flex flex-wrap gap-1">
              {d.codes.map((c) => (
                <code
                  key={c.value}
                  title={c.instruction}
                  className="rounded-input bg-accent/15 px-1.5 font-mono text-caption text-accent"
                >
                  {c.value}
                </code>
              ))}
            </dd>
          </div>
        )}
      </dl>
      {d.requirements.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-1.5">
          {d.requirements.map((r) => (
            <li
              key={r}
              className="rounded-input border border-border px-2 py-0.5 text-caption text-muted"
            >
              {r}
            </li>
          ))}
        </ul>
      )}
      {d.context && <p className="mt-3 text-small text-muted">{d.context}</p>}
    </Card>
  );
}

function Timeline({ items }: { items: ApplicationDetail["timeline"] }) {
  const now = new Date().toISOString();
  return (
    <Card title="Timeline">
      <ol className="relative flex flex-col gap-3 pl-5 before:absolute before:top-1.5 before:bottom-1.5 before:left-[5px] before:w-px before:bg-border">
        {items.map((item) => {
          const future = item.at > now;
          return (
            <li key={`${item.kind}-${item.at}`} className="relative text-small">
              <span
                className={cx(
                  "absolute top-1.5 -left-5 size-[11px] rounded-full border-2 border-surface",
                  future
                    ? "bg-border"
                    : item.kind === "draft" || item.kind === "created"
                      ? "bg-muted"
                      : "bg-accent",
                )}
                aria-hidden
              />
              <p className={future ? "text-muted" : ""}>{item.label}</p>
              <time className="text-caption text-muted" dateTime={item.at}>
                {future ? relativeDay(item.at) : longDate(item.at)}
              </time>
            </li>
          );
        })}
      </ol>
    </Card>
  );
}
