"use client";

import {
  CircleAlert,
  CircleCheck,
  CircleDashed,
  CircleX,
  EyeOff,
  Mail,
  Send,
  Sparkles,
  Wrench,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useRef, useState, useTransition } from "react";
import { PenLine } from "lucide-react";
import { useToast } from "@applyvue/ui/toast";
import { History } from "@/components/proposal/History";
import { ProposalEditor, type ProposalEditorHandle } from "@/components/proposal/ProposalEditor";
import { restoreVersion, startProposal, type SavedDoc } from "@/lib/documents/actions";
import { Button } from "@applyvue/ui/Button";
import { Card } from "@applyvue/ui/Card";
import { CopyButton } from "@applyvue/ui/CopyButton";
import { cx } from "@applyvue/ui/cx";
import { rise } from "@applyvue/ui/motion";
import type { CheckState } from "@applyvue/core/records";
import { FitCard } from "@/components/FitCard";
import { StageMenu } from "@/components/StageMenu";
import { useStageChange } from "@/components/useStageChange";
import type { AppDetail, Version } from "@/lib/data/applications";
import type { ProofSetup } from "@/lib/data/proof";
import { ProofLinkCard } from "@/components/ProofLinkCard";
import { WriteProposal } from "@/components/WriteProposal";
import { longDate, relativeDay } from "@/lib/format";
import { channelLabel } from "@/lib/stages";

export function Detail({
  app: initial,
  proof,
  noteLimit,
}: {
  app: AppDetail;
  proof: ProofSetup;
  noteLimit: number;
}) {
  const { items, change, pending } = useStageChange([initial]);
  const app = items[0] ?? initial;
  const count = app.drafts.length;
  // The version the user picked, or null for the newest, so a new version shows as it arrives.
  const [picked, setPicked] = useState<number | null>(null);
  const selected = picked !== null && picked < count ? picked : count - 1;
  const version = app.drafts[selected];

  // The editor keeps its own text once open; it is replaced only when the user starts from a
  // draft or restores a version, which remounts it (generation).
  const [doc, setDoc] = useState<SavedDoc | null>(app.proposal);
  const [generation, setGeneration] = useState(0);
  const editorRef = useRef<ProposalEditorHandle>(null);
  const [opening, startOpening] = useTransition();
  const toast = useToast();
  const replace = (next: SavedDoc) => {
    setDoc(next);
    setGeneration((g) => g + 1);
  };
  // Unsaved typing is saved first, so the version it replaces is in the history.
  const flushed = async (): Promise<number | null> =>
    editorRef.current ? editorRef.current.flush() : (doc?.version ?? null);

  const useDraft = (draftVersion: number) => {
    startOpening(async () => {
      if (doc && (await flushed()) === null) {
        toast("Save your changes first, then try again.");
        return;
      }
      const result = await startProposal(app.id, draftVersion);
      if (result.ok) replace(result.doc);
      else toast(result.error);
    });
  };
  const restore = async (entry: { id: string }) => {
    const base = await flushed();
    if (base === null) {
      toast("Save your changes first, then try again.");
      return;
    }
    const result = await restoreVersion(app.id, entry.id, base);
    if (result.ok) replace(result.doc);
    else toast(result.error);
  };

  return (
    <>
      <motion.header
        variants={rise}
        initial="hidden"
        animate="show"
        className="flex flex-col gap-4 sm:flex-row sm:items-start"
      >
        <div className="min-w-0 flex-1">
          <h1 className="text-title font-semibold text-balance lg:text-display">{app.title}</h1>
          <p className="mt-1 text-body text-muted">
            {app.subtitle}
            {app.contact && app.kind === "application" ? ` · ${app.contact}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StageMenu
            stage={app.stage}
            lostReason={app.lostReason}
            disabled={pending}
            onChange={(stage, reason) => {
              change(app.id, stage, reason);
            }}
          />
          {app.stage === "drafted" && (
            <Button
              variant="primary"
              icon={Send}
              disabled={pending}
              onClick={() => {
                change(app.id, "sent");
              }}
            >
              Mark as sent
            </Button>
          )}
        </div>
      </motion.header>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="flex min-w-0 flex-col gap-5">
          {app.details.request && (
            <motion.p
              variants={rise}
              initial="hidden"
              animate="show"
              custom={1}
              className="rounded-card border border-border bg-surface-2/50 px-4 py-3 text-small"
            >
              <span className="text-muted">You asked: </span>
              {app.details.request}
            </motion.p>
          )}
          {doc && (
            <motion.div variants={rise} initial="hidden" animate="show" custom={2}>
              <ProposalEditor
                key={`${doc.id}:${String(generation)}`}
                ref={editorRef}
                doc={doc}
                showSubject={doc.subject !== null || app.channel === "email"}
                channel={app.channel}
                noteLimit={noteLimit}
              />
            </motion.div>
          )}
          {doc && version && <h2 className="-mb-3 text-small font-medium text-muted">AI drafts</h2>}
          {version ? (
            <motion.div variants={rise} initial="hidden" animate="show" custom={2}>
              <MessageCard
                action={
                  app.kind === "application" ? (
                    <Button
                      variant={doc ? "ghost" : "primary"}
                      icon={PenLine}
                      disabled={opening}
                      onClick={() => {
                        useDraft(version.number);
                      }}
                    >
                      {doc ? "Use this version" : "Edit"}
                    </Button>
                  ) : null
                }
                versions={app.drafts}
                selected={selected}
                onSelect={(i) => {
                  setPicked(i === count - 1 ? null : i);
                }}
                version={version}
              />
            </motion.div>
          ) : app.kind === "application" ? null : (
            <Card title="Draft">
              <p className="text-small text-muted">No draft yet.</p>
            </Card>
          )}
          {app.kind === "application" && (
            <WriteProposal
              applicationId={app.id}
              channel={app.channel}
              status={app.draftStatus}
              error={app.draftError}
              hasDraft={count > 0}
            />
          )}
          {version && version.content.gaps.length + version.content.unresolved.length > 0 && (
            <motion.div variants={rise} initial="hidden" animate="show" custom={3}>
              <Card
                title="Only for you"
                action={<EyeOff size={14} className="text-muted" aria-label="Never in the draft" />}
              >
                <ul className="flex flex-col gap-2 text-small">
                  {[...version.content.gaps, ...version.content.unresolved].map((gap) => (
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
          {doc && app.history.length > 0 && (
            <motion.div variants={rise} initial="hidden" animate="show" custom={2}>
              <History entries={app.history} onRestore={restore} />
            </motion.div>
          )}
          {app.kind === "application" && (
            <motion.div variants={rise} initial="hidden" animate="show" custom={2}>
              <ProofLinkCard applicationId={app.id} setup={proof} />
            </motion.div>
          )}
          {app.kind === "application" && (
            <motion.div variants={rise} initial="hidden" animate="show" custom={2}>
              <FitCard
                jobId={app.jobId}
                fit={app.fit}
                status={app.fitStatus}
                error={app.fitError}
              />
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

function versionTab(v: Version) {
  if (v.kind === "followup") return "Follow-up";
  if (v.kind === "reply") return "Reply";
  return `v${String(v.number)}`;
}

function MessageCard({
  versions,
  selected,
  onSelect,
  version,
  action,
}: {
  action?: React.ReactNode;
  versions: Version[];
  selected: number;
  onSelect: (i: number) => void;
  version: Version;
}) {
  const { subject, body, answers, label } = version.content;
  const full = [subject ? `Subject: ${subject}` : null, body].filter(Boolean).join("\n\n");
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
              <span className="relative">{versionTab(v)}</span>
            </button>
          ))}
        </div>
        <span className="ml-auto text-caption text-muted">
          {label || channelLabel(version.channel)}
        </span>
        <CopyButton text={full} />
        {action}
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
          {subject && (
            <p className="mb-4 flex items-center gap-2 border-b border-border pb-4 text-body">
              <Mail size={14} className="text-muted" aria-hidden />
              <span className="text-muted">Subject</span>
              <span className="font-medium">{subject}</span>
            </p>
          )}
          <p className="text-[15px] leading-7 whitespace-pre-wrap">{body}</p>
          {answers.length > 0 && (
            <dl className="mt-5 flex flex-col gap-3 border-t border-border pt-4">
              {answers.map((a) => (
                <div key={a.question}>
                  <dt className="text-small font-medium">{a.question}</dt>
                  <dd className="text-small text-muted">{a.answer}</dd>
                </div>
              ))}
            </dl>
          )}
          <p className="num mt-5 text-caption text-muted">
            {body.trim() ? body.trim().split(/\s+/).length : 0} words ·{" "}
            {longDate(version.createdAt)}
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

function Details({ app }: { app: AppDetail }) {
  const d = app.details;
  const rows: [string, string | null][] = [
    ["Contact", d.contact],
    ["Email", d.email],
    ["Deadline", d.deadline],
    ["Link", d.link],
  ];
  const shown = rows.filter(([, v]) => v);
  if (shown.length === 0 && d.codes.length === 0 && d.requirements.length === 0 && !d.context)
    return null;
  return (
    <Card title="From the post">
      <dl className="flex flex-col gap-2 text-small">
        {shown.map(([k, v]) => (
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

function Timeline({ items }: { items: AppDetail["timeline"] }) {
  const now = new Date().toISOString();
  return (
    <Card title="Timeline">
      <ol className="relative flex flex-col gap-3 pl-5 before:absolute before:top-1.5 before:bottom-1.5 before:left-[5px] before:w-px before:bg-border">
        {items.map((item) => {
          const future = item.at > now;
          return (
            <li key={`${item.kind}-${item.at}-${item.label}`} className="relative text-small">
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
