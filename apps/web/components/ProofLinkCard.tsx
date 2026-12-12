"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ExternalLink, Link2, Link2Off } from "lucide-react";
import { Button } from "@applyvue/ui/Button";
import { Card } from "@applyvue/ui/Card";
import { CopyButton } from "@applyvue/ui/CopyButton";
import { useToast } from "@applyvue/ui/toast";
import type { ProofSetup } from "@/lib/data/proof";
import { createProofLink, setProofProjects, turnOffProofLink } from "@/lib/share/actions";
import { relativeDay } from "@/lib/format";

const MAX = 6;

function viewsLine(link: NonNullable<ProofSetup["link"]>): string {
  if (link.visits === 0) return "Not opened yet.";
  const minutes = Math.round(link.seconds / 60);
  const time = link.seconds < 60 ? "under a minute" : `${String(minutes)} min`;
  const people = link.visitors === 1 ? "1 person" : `${String(link.visitors)} people`;
  const times = link.visits === 1 ? "once" : `${String(link.visits)} times`;
  return `Opened ${times} by ${people}, ${time} on the page${
    link.lastAt ? `, last ${relativeDay(link.lastAt).toLowerCase()}` : ""
  }.`;
}

/**
 * The application's proof page: a public link showing chosen Ready projects, made here and
 * pasted into the proposal. Shows when the client opened it.
 */
export function ProofLinkCard({
  applicationId,
  setup,
}: {
  applicationId: string;
  setup: ProofSetup;
}) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const { link, projects } = setup;
  const [picked, setPicked] = useState<string[]>(link ? link.projectIds : setup.suggested);
  const [editing, setEditing] = useState(false);

  const run = (
    action: () => Promise<{ ok: true } | { ok: false; error: string }>,
    done?: string,
  ) => {
    start(async () => {
      const result = await action();
      if (!result.ok) {
        toast(result.error);
        return;
      }
      setEditing(false);
      if (done) toast(done);
      router.refresh();
    });
  };

  if (projects.length === 0) {
    return (
      <Card title="Proof page">
        <p className="text-small text-muted">
          A page with your best work for this client, with a link you can put in the proposal. Mark
          projects Ready in your{" "}
          <Link
            href="/app/library"
            className="text-accent underline underline-offset-2 hover:decoration-2"
          >
            library
          </Link>{" "}
          first.
        </p>
      </Card>
    );
  }

  const toggle = (id: string) => {
    setPicked((p) =>
      p.includes(id) ? p.filter((x) => x !== id) : p.length < MAX ? [...p, id] : p,
    );
  };
  const chooser = (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="mb-1 text-caption text-muted">
        Projects to show ({picked.length} of up to {MAX}), in this order
      </legend>
      {[...projects]
        .sort((a, b) => {
          const ia = picked.indexOf(a.id);
          const ib = picked.indexOf(b.id);
          return (ia < 0 ? MAX : ia) - (ib < 0 ? MAX : ib);
        })
        .map((p) => (
          <label key={p.id} className="flex items-center gap-2 text-small">
            <input
              type="checkbox"
              checked={picked.includes(p.id)}
              disabled={!picked.includes(p.id) && picked.length >= MAX}
              onChange={() => {
                toggle(p.id);
              }}
              className="accent-[var(--accent)]"
            />
            <span className="min-w-0 truncate">{p.title}</span>
          </label>
        ))}
    </fieldset>
  );

  if (!link) {
    return (
      <Card title="Proof page">
        <div className="flex flex-col gap-3">
          <p className="text-small text-muted">
            A page with your best work for this client. Put the link in your proposal and see when
            they open it.
          </p>
          {chooser}
          <Button
            variant="primary"
            icon={Link2}
            disabled={pending || picked.length === 0}
            onClick={() => {
              run(
                () => createProofLink(applicationId, picked),
                "Link ready. Copy it into your proposal.",
              );
            }}
          >
            {pending ? "Making link…" : "Make link"}
          </Button>
        </div>
      </Card>
    );
  }

  return (
    <Card title="Proof page">
      <div className="flex flex-col gap-3">
        <div className="flex items-center gap-1.5">
          <input
            readOnly
            value={link.url}
            aria-label="Proof page link"
            onFocus={(e) => {
              e.currentTarget.select();
            }}
            className="h-9 min-w-0 flex-1 rounded-input border border-border bg-surface-2/50 px-2 font-mono text-caption"
          />
          <CopyButton text={link.url} label="Copy" />
        </div>
        <p className="text-small" role="status">
          {viewsLine(link)}
        </p>
        {editing ? (
          <>
            {chooser}
            <div className="flex gap-2">
              <Button
                variant="primary"
                disabled={pending || picked.length === 0}
                onClick={() => {
                  run(() => setProofProjects(link.id, picked), "Saved. The link stays the same.");
                }}
              >
                Save
              </Button>
              <Button
                variant="ghost"
                onClick={() => {
                  setPicked(link.projectIds);
                  setEditing(false);
                }}
              >
                Cancel
              </Button>
            </div>
          </>
        ) : (
          <div className="flex flex-wrap gap-x-3 gap-y-1 text-small">
            <a
              href={link.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-accent underline-offset-2 hover:underline"
            >
              Open <ExternalLink size={12} aria-hidden />
            </a>
            <button
              type="button"
              onClick={() => {
                setEditing(true);
              }}
              className="text-muted hover:text-text"
            >
              Change projects ({link.projectIds.length})
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => {
                if (
                  window.confirm(
                    "Turn off this link? Anyone opening it will see that it is not available.",
                  )
                ) {
                  run(() => turnOffProofLink(link.id), "Link turned off.");
                }
              }}
              className="inline-flex items-center gap-1 text-muted hover:text-danger"
            >
              <Link2Off size={12} aria-hidden /> Turn off
            </button>
          </div>
        )}
      </div>
    </Card>
  );
}
