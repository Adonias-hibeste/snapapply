import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { projectFromRow } from "@applyvue/db/v1/library";
import { requireWorkspace } from "@/lib/library/workspace";
import { ProjectForm } from "./ProjectForm";

export const metadata: Metadata = { title: "Project" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function ProjectPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ added?: string }>;
}) {
  const [{ id }, { added }] = await Promise.all([params, searchParams]);
  const isNew = id === "new";
  if (!isNew && !UUID.test(id)) notFound();

  const { supabase } = await requireWorkspace();
  let project = null;
  if (!isNew) {
    const { data } = await supabase.from("portfolio_items").select("*").eq("id", id).maybeSingle();
    if (!data) notFound();
    project = projectFromRow(data);
  }

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <div>
        <Link
          href="/app/library"
          className="inline-flex items-center gap-1.5 text-small text-muted hover:text-text"
        >
          <ArrowLeft size={14} aria-hidden /> Library
        </Link>
        <h1 className="mt-2 text-title font-semibold text-balance lg:text-display">
          {project?.title ?? "New project"}
        </h1>
        <p className="mt-1 text-body text-muted">
          Write what you would say in an interview. Drafts quote this as it is, so leave out
          anything you can't back up.
        </p>
      </div>
      <ProjectForm key={project?.updatedAt ?? "new"} project={project} justAdded={added === "1"} />
    </div>
  );
}
