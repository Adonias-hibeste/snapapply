"use client";

import { PlansLink } from "@/components/PlansLink";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, PenLine, TriangleAlert } from "lucide-react";
import { Button } from "@applyvue/ui/Button";
import { Card } from "@applyvue/ui/Card";
import { requestDraft } from "@/lib/drafts/actions";
import { CHANNELS } from "@/lib/stages";

export type DraftStatus = "pending" | "drafting" | "done" | "failed" | null;
const POLL_MS = 2000;
const input =
  "w-full rounded-card border border-border bg-surface px-3 text-body outline-none transition-colors placeholder:text-muted focus:border-accent";

/**
 * Asks for a draft (first or another version) on a channel, with an optional instruction such
 * as "shorter" or "mention the booking app". The worker writes and checks it; the page refreshes
 * every two seconds until the new version is there.
 */
export function WriteProposal({
  applicationId,
  channel,
  status,
  error,
  hasDraft,
}: {
  applicationId: string;
  channel: string;
  status: DraftStatus;
  error: string | null;
  hasDraft: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [problem, setProblem] = useState<string | null>(null);
  const [upgrade, setUpgrade] = useState(false);
  const [target, setTarget] = useState(channel in CHANNELS ? channel : "email");
  const [instruction, setInstruction] = useState("");
  const writing = status === "pending" || status === "drafting";

  useEffect(() => {
    if (!writing) return;
    const timer = setInterval(() => {
      router.refresh();
    }, POLL_MS);
    return () => {
      clearInterval(timer);
    };
  }, [writing, router]);

  if (writing) {
    return (
      <Card title={hasDraft ? "New version" : "Proposal"}>
        <p className="flex items-center gap-2 text-small text-muted" role="status">
          <LoaderCircle size={16} className="animate-spin" aria-hidden />
          Writing and checking it against your library. This takes about half a minute.
        </p>
      </Card>
    );
  }

  return (
    <Card title={hasDraft ? "New version" : "Proposal"}>
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          setProblem(null);
          start(async () => {
            const res = await requestDraft(applicationId, target, instruction);
            if (!res.ok) {
              setProblem(res.error);
              setUpgrade("upgrade" in res);
            } else {
              setInstruction("");
              router.refresh();
            }
          });
        }}
      >
        {status === "failed" && error && (
          <p className="flex items-start gap-2 text-small text-danger" role="alert">
            <TriangleAlert size={16} className="mt-0.5 shrink-0" aria-hidden />
            {error}
          </p>
        )}
        <div className="grid gap-3 sm:grid-cols-[180px_1fr]">
          <label className="flex flex-col gap-1.5">
            <span className="text-caption text-muted">Where it goes</span>
            <select
              value={target}
              onChange={(e) => {
                setTarget(e.target.value);
              }}
              className={`${input} h-10`}
            >
              {Object.entries(CHANNELS)
                .filter(([key]) => key !== "general")
                .map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
            </select>
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-caption text-muted">Anything to change? (optional)</span>
            <input
              value={instruction}
              maxLength={500}
              onChange={(e) => {
                setInstruction(e.target.value);
              }}
              placeholder={
                hasDraft ? "Shorter, and lead with the booking app" : "Lead with the booking app"
              }
              className={`${input} h-10`}
            />
          </label>
        </div>
        {problem && (
          <p className="text-small text-danger" role="alert">
            {problem} {upgrade && <PlansLink />}
          </p>
        )}
        <Button
          type="submit"
          variant="primary"
          icon={PenLine}
          disabled={pending}
          className="self-start"
        >
          {hasDraft ? "Write another version" : "Write proposal"}
        </Button>
        <p className="text-caption text-muted">
          Uses only Ready facts and projects from your library. Anything missing is listed for you,
          never made up.
        </p>
      </form>
    </Card>
  );
}
