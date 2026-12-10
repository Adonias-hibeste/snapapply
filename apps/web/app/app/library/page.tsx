import type { Metadata } from "next";
import Link from "next/link";
import { FileUp, Plus, Sparkles } from "lucide-react";
import { GAP_LABELS, projectGaps } from "@applyvue/core/library";
import { loadLibrary } from "@applyvue/db/v1/library";
import { requireWorkspace } from "@/lib/library/workspace";
import { FactsEditor } from "./FactsEditor";
import { StatusPill } from "./StatusPill";

export const metadata: Metadata = { title: "Library" };

const button =
  "inline-flex h-9 items-center gap-2 rounded-card px-3 text-body font-medium transition-[background-color,filter]";

export default async function LibraryPage() {
  const { supabase, workspaceId } = await requireWorkspace();
  const [{ facts, projects }, { count: open }] = await Promise.all([
    loadLibrary(supabase, workspaceId),
    supabase.from("suggestions").select("id", { count: "exact", head: true }).eq("status", "open"),
  ]);
  const ready = projects.filter((p) => p.status === "ready").length;

  return (
    <div className="flex max-w-5xl flex-col gap-8">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-title font-semibold lg:text-display">Library</h1>
          <p className="mt-1 max-w-xl text-body text-muted">
            Everything drafts may say about you. Only items marked Ready are used, and nothing is
            added without you.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/app/library/sources"
            className={`${button} border border-border bg-surface hover:bg-surface-2`}
          >
            <FileUp size={16} strokeWidth={1.75} aria-hidden />
            Import CV or website
          </Link>
          <Link
            href="/app/library/projects/new"
            className={`${button} bg-accent text-accent-fg hover:brightness-110`}
          >
            <Plus size={16} strokeWidth={1.75} aria-hidden />
            Add project
          </Link>
        </div>
      </header>

      {(open ?? 0) > 0 && (
        <Link
          href="/app/library/sources"
          className="flex items-center gap-3 rounded-card border border-accent/40 bg-accent/10 px-4 py-3 text-body transition-colors hover:bg-accent/15"
        >
          <Sparkles size={18} strokeWidth={1.75} className="text-accent" aria-hidden />
          <span className="flex-1">
            <span className="font-medium">
              {open} {open === 1 ? "suggestion" : "suggestions"} to review
            </span>
            <span className="text-muted"> from your imports.</span>
          </span>
          <span className="text-small font-medium text-accent">Review</span>
        </Link>
      )}

      <section aria-labelledby="projects-heading" className="flex flex-col gap-3">
        <div className="flex items-baseline justify-between gap-3">
          <h2 id="projects-heading" className="text-heading font-semibold">
            Projects
          </h2>
          <p className="text-small text-muted">
            {ready} of {projects.length} ready
          </p>
        </div>
        {projects.length === 0 ? (
          <div className="rounded-card border border-dashed border-border p-6 text-center">
            <p className="font-medium">No projects yet</p>
            <p className="mt-1 text-small text-muted">
              Add one by hand, import your CV or website, or send the bot "new project" with a short
              description.
            </p>
          </div>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2">
            {projects.map((p) => {
              const gaps = projectGaps(p);
              return (
                <li key={p.id}>
                  <Link
                    href={`/app/library/projects/${p.id}`}
                    className="flex h-full flex-col gap-2 rounded-card border border-border bg-surface p-4 transition-colors hover:border-muted"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="font-semibold text-balance">{p.title}</h3>
                      <StatusPill status={p.status} />
                    </div>
                    <p className="line-clamp-2 text-small text-muted">
                      {p.built || "What you built isn't written yet."}
                    </p>
                    {p.tags.length > 0 && (
                      <ul className="flex flex-wrap gap-1.5" aria-label="Tags">
                        {p.tags.slice(0, 6).map((t) => (
                          <li
                            key={t}
                            className="rounded-full bg-surface-2 px-2 py-0.5 text-caption text-muted"
                          >
                            {t}
                          </li>
                        ))}
                      </ul>
                    )}
                    {gaps.length > 0 && (
                      <p className="mt-auto pt-1 text-caption text-warning">
                        Add {gaps.map((g) => GAP_LABELS[g]).join(", ")}
                      </p>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section aria-labelledby="facts-heading" className="flex flex-col gap-3">
        <div>
          <h2 id="facts-heading" className="text-heading font-semibold">
            About you
          </h2>
          <p className="mt-1 text-small text-muted">
            Skills, experience, education, links and rates. Private facts (phone, address) are never
            put in a draft.
          </p>
        </div>
        <FactsEditor facts={facts} />
      </section>
    </div>
  );
}
