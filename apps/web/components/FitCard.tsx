"use client";

import { useEffect, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LoaderCircle, RefreshCw, TriangleAlert } from "lucide-react";
import { Button } from "@applyvue/ui/Button";
import { Card } from "@applyvue/ui/Card";
import { cx } from "@applyvue/ui/cx";
import { FitRing } from "@applyvue/ui/FitRing";
import { scoreAgain } from "@/lib/fit/actions";

export interface Fit {
  score: number;
  verdict: string;
  reasons: string[];
  redFlags: string[];
}
export type FitStatus = "pending" | "scoring" | "done" | "failed" | null;

const VERDICTS: Record<string, { label: string; tone: string }> = {
  apply: { label: "Apply", tone: "bg-success/15 text-success" },
  maybe: { label: "Maybe", tone: "bg-warning/15 text-warning" },
  skip: { label: "Skip", tone: "bg-danger/15 text-danger" },
};
const POLL_MS = 2000;

/** The job's fit: score, Apply/Maybe/Skip, reasons and warnings. The user decides. */
export function FitCard({
  jobId,
  fit,
  status,
  error,
}: {
  jobId: string;
  fit: Fit | null;
  status: FitStatus;
  error: string | null;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const scoring = status === "pending" || status === "scoring";

  // While the worker scores, the page checks again every two seconds.
  useEffect(() => {
    if (!scoring) return;
    const timer = setInterval(() => {
      router.refresh();
    }, POLL_MS);
    return () => {
      clearInterval(timer);
    };
  }, [scoring, router]);

  const again = (
    <Button
      variant="ghost"
      icon={RefreshCw}
      disabled={pending || scoring}
      onClick={() => {
        start(async () => {
          await scoreAgain(jobId);
          router.refresh();
        });
      }}
    >
      {fit || status === "failed" ? "Score again" : "Score this job"}
    </Button>
  );

  return (
    <Card title="Fit">
      {scoring ? (
        <p role="status" className="flex items-center gap-2 text-small text-muted">
          <LoaderCircle size={16} strokeWidth={1.75} className="animate-spin" aria-hidden />
          Comparing with your library…
        </p>
      ) : status === "failed" ? (
        <div className="flex flex-col gap-2">
          <p role="alert" className="text-small text-danger">
            {error ?? "This couldn't be scored."}
          </p>
          {error?.includes("library") && (
            <Link href="/app/library" className="text-small text-accent hover:underline">
              Open your library
            </Link>
          )}
          <div>{again}</div>
        </div>
      ) : fit ? (
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-4">
            <FitRing score={fit.score} size={64} />
            <div className="flex flex-col gap-1">
              <span
                className={cx(
                  "w-fit rounded-full px-2 py-0.5 text-caption font-semibold",
                  VERDICTS[fit.verdict]?.tone,
                )}
              >
                {VERDICTS[fit.verdict]?.label ?? fit.verdict}
              </span>
              <span className="text-caption text-muted">A suggestion. You decide.</span>
            </div>
          </div>
          <ul className="flex min-w-0 flex-col gap-1 text-small">
            {fit.reasons.map((reason) => {
              const against = reason.startsWith("-");
              return (
                <li key={reason} className="flex gap-1.5">
                  <span
                    className={cx("num font-semibold", against ? "text-muted" : "text-success")}
                    aria-hidden
                  >
                    {against ? "–" : "+"}
                  </span>
                  <span className={against ? "text-muted" : ""}>
                    {reason.replace(/^[+-]\s*/, "")}
                  </span>
                </li>
              );
            })}
          </ul>
          {fit.redFlags.length > 0 && (
            <ul className="flex flex-col gap-1 text-small">
              {fit.redFlags.map((flag) => (
                <li key={flag} className="flex gap-1.5 text-warning">
                  <TriangleAlert
                    size={14}
                    strokeWidth={2}
                    className="mt-0.5 shrink-0"
                    aria-hidden
                  />
                  <span>{flag}</span>
                </li>
              ))}
            </ul>
          )}
          <div>{again}</div>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          <p className="text-small text-muted">Not scored yet.</p>
          <div>{again}</div>
        </div>
      )}
    </Card>
  );
}
