"use client";

import { ArrowUpRight, LoaderCircle, X } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { FitRing } from "@applyvue/ui/FitRing";
import { applicationOverview, type Overview } from "@/lib/app/overview";
import type { LostReason, Stage } from "@/lib/stages";
import { StageMenu } from "./StageMenu";
import { Timeline } from "./Timeline";

/**
 * One application at a glance, over the tracker: stage, fit, the proposal, the post's contact
 * details and the full timeline. The full page is one click away for editing.
 */
export function ApplicationDrawer({
  id,
  stage,
  lostReason,
  onClose,
  onChange,
}: {
  id: string;
  /** From the tracker, so a change made here and one made on the board never disagree. */
  stage: Stage;
  lostReason: string | null;
  onClose: () => void;
  onChange: (stage: Stage, lostReason?: LostReason) => void;
}) {
  const [data, setData] = useState<Overview | null | "missing">(null);
  const close = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let live = true;
    setData(null);
    void applicationOverview(id).then((o) => {
      if (live) setData(o ?? "missing");
    });
    return () => {
      live = false;
    };
  }, [id, stage]);

  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    close.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      back?.focus();
    };
  }, [onClose]);

  const o = data && data !== "missing" ? data : null;
  return (
    <div className="fixed inset-0 z-40">
      <motion.div
        className="absolute inset-0 bg-overlay"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        onClick={onClose}
        aria-hidden
      />
      <motion.aside
        role="dialog"
        aria-modal="true"
        aria-label={o?.title ?? "Application"}
        initial={{ x: 40, opacity: 0 }}
        animate={{ x: 0, opacity: 1 }}
        transition={{ type: "spring", stiffness: 420, damping: 38 }}
        className="absolute inset-y-0 right-0 flex w-full max-w-md flex-col overflow-y-auto border-l border-border bg-bg shadow-2xl"
      >
        <header className="sticky top-0 z-10 flex items-start gap-3 border-b border-border bg-bg/95 px-5 py-4 backdrop-blur">
          <div className="min-w-0 flex-1">
            <h2 className="text-body-lg font-semibold text-balance">{o?.title ?? " "}</h2>
            {o && <p className="mt-0.5 truncate text-small text-muted">{o.subtitle}</p>}
          </div>
          <button
            ref={close}
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="grid size-8 place-items-center rounded-input text-muted hover:bg-surface-2 hover:text-text"
          >
            <X size={16} aria-hidden />
          </button>
        </header>

        {data === null ? (
          <p className="flex items-center gap-2 px-5 py-6 text-small text-muted" role="status">
            <LoaderCircle size={14} className="animate-spin" aria-hidden /> Loading
          </p>
        ) : data === "missing" ? (
          <p className="px-5 py-6 text-small text-muted">This application no longer exists.</p>
        ) : (
          <div className="flex flex-col gap-5 px-5 py-5">
            <div className="flex flex-wrap items-center gap-3">
              <StageMenu stage={stage} lostReason={lostReason} onChange={onChange} align="left" />
              {data.fit && (
                <span className="flex items-center gap-2 text-small text-muted">
                  <FitRing score={data.fit.score} size={30} />
                  {data.fit.verdict === "apply" ? "Worth applying" : "Fit"}
                </span>
              )}
              <Link
                href={`/app/applications/${data.id}`}
                className="ml-auto inline-flex items-center gap-1 text-small font-medium text-accent hover:underline"
              >
                Open <ArrowUpRight size={14} aria-hidden />
              </Link>
            </div>

            {data.text && (
              <section>
                <h3 className="mb-1.5 text-caption font-medium tracking-wide text-muted uppercase">
                  Proposal
                </h3>
                <p className="line-clamp-[12] text-small whitespace-pre-line">{data.text}</p>
              </section>
            )}

            {(data.details.email ?? data.details.contact ?? data.details.link) && (
              <dl className="grid grid-cols-[72px_1fr] gap-x-3 gap-y-1 text-small">
                {data.details.contact && (
                  <>
                    <dt className="text-muted">Contact</dt>
                    <dd className="break-words">{data.details.contact}</dd>
                  </>
                )}
                {data.details.email && (
                  <>
                    <dt className="text-muted">Email</dt>
                    <dd className="break-all">{data.details.email}</dd>
                  </>
                )}
                {data.details.link && (
                  <>
                    <dt className="text-muted">Link</dt>
                    <dd className="break-all">{data.details.link}</dd>
                  </>
                )}
              </dl>
            )}

            <Timeline items={data.timeline} />
          </div>
        )}
      </motion.aside>
    </div>
  );
}
