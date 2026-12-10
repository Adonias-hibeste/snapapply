import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requireWorkspace } from "@/lib/library/workspace";
import { AddSources } from "./AddSources";
import { SourceList, type SourceView } from "./SourceList";
import { Suggestions, type SuggestionView } from "./Suggestions";

export const metadata: Metadata = { title: "Import" };

export default async function SourcesPage() {
  const { supabase } = await requireWorkspace();
  const [{ data: sources }, { data: suggestions }, { data: projects }] = await Promise.all([
    supabase
      .from("knowledge_sources")
      .select("id, kind, label, url, status, error, read_at, created_at")
      .order("created_at", { ascending: false }),
    supabase
      .from("suggestions")
      .select("id, kind, payload, evidence, source_id, target_project_id, created_at")
      .eq("status", "open")
      .order("created_at"),
    supabase.from("portfolio_items").select("id, title"),
  ]);
  const titles = new Map((projects ?? []).map((p) => [p.id, p.title]));
  const labels = new Map((sources ?? []).map((s) => [s.id, s.label || s.url || "Source"]));

  const sourceViews: SourceView[] = (sources ?? []).map((s) => ({
    id: s.id,
    kind: s.kind as SourceView["kind"],
    label: s.label || s.url || "Source",
    url: s.url,
    status: s.status as SourceView["status"],
    error: s.error,
    readAt: s.read_at,
    open: (suggestions ?? []).filter((x) => x.source_id === s.id).length,
  }));
  const suggestionViews: SuggestionView[] = (suggestions ?? []).map((s) => ({
    id: s.id,
    kind: s.kind as SuggestionView["kind"],
    payload: s.payload as Record<string, unknown>,
    evidence: s.evidence,
    sourceId: s.source_id,
    sourceLabel: labels.get(s.source_id) ?? "a source",
    targetTitle: s.target_project_id ? (titles.get(s.target_project_id) ?? null) : null,
  }));

  return (
    <div className="flex max-w-4xl flex-col gap-8">
      <div>
        <Link
          href="/app/library"
          className="inline-flex items-center gap-1.5 text-small text-muted hover:text-text"
        >
          <ArrowLeft size={14} aria-hidden /> Library
        </Link>
        <h1 className="mt-2 text-title font-semibold lg:text-display">Import</h1>
        <p className="mt-1 max-w-2xl text-body text-muted">
          Give Applyvue your CV, your portfolio site or a few lines about a project. It suggests
          facts and projects, each with the line it came from. Nothing is used in a draft until you
          accept it.
        </p>
      </div>

      <AddSources />

      {suggestionViews.length > 0 && <Suggestions items={suggestionViews} />}

      <SourceList sources={sourceViews} />
    </div>
  );
}
