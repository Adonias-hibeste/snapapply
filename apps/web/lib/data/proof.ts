import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@applyvue/db/v1/database.types";
import { storedExtraction } from "@applyvue/core/capture";
import { matchTerms } from "@applyvue/core/matching";
import { env } from "../env";
import { linkToken } from "../share/tokens";

type Db = SupabaseClient<Database>;

/** How many projects a new link starts with. */
const SUGGESTED = 3;

export interface ProofLinkInfo {
  id: string;
  url: string;
  projectIds: string[];
  createdAt: string;
  visitors: number;
  visits: number;
  seconds: number;
  lastAt: string | null;
}

export interface ProofSetup {
  link: ProofLinkInfo | null;
  /** The library's Ready projects, which are the only ones a page may show. */
  projects: { id: string; title: string }[];
  /** The best matches for this job, used to start a new link. */
  suggested: string[];
}

export const proofUrl = (linkId: string) =>
  `${env.siteUrl()}/p/${linkToken(env.shareSecret(), linkId)}`;

export async function getProofSetup(db: Db, applicationId: string): Promise<ProofSetup> {
  const [{ data: link }, { data: projects }, { data: app }] = await Promise.all([
    db
      .from("share_links")
      .select("id, project_ids, created_at, views(visits, seconds, last_at)")
      .eq("application_id", applicationId)
      .eq("kind", "proof")
      .is("revoked_at", null)
      .maybeSingle(),
    db
      .from("portfolio_items")
      .select("id, title")
      .eq("status", "ready")
      .order("position")
      .order("created_at"),
    db
      .from("applications")
      .select("workspace_id, job:jobs!inner(extraction)")
      .eq("id", applicationId)
      .maybeSingle(),
  ]);

  let suggested: string[] = [];
  const job = storedExtraction((app?.job as { extraction: unknown } | undefined)?.extraction);
  if (!link && app && job && projects?.length) {
    const { data: matches } = await db.rpc("match_projects", {
      workspace_id: app.workspace_id,
      terms: matchTerms(job),
      max_results: SUGGESTED,
    });
    suggested = (matches ?? []).map((m) => m.project_id);
  }
  // With no match, the first Ready projects in library order.
  if (!link && suggested.length === 0) {
    suggested = (projects ?? []).slice(0, SUGGESTED).map((p) => p.id);
  }

  const views = link?.views ?? [];
  return {
    link: link && {
      id: link.id,
      url: proofUrl(link.id),
      projectIds: link.project_ids,
      createdAt: link.created_at,
      visitors: views.length,
      visits: views.reduce((n, v) => n + v.visits, 0),
      seconds: views.reduce((n, v) => n + v.seconds, 0),
      lastAt:
        views
          .map((v) => v.last_at)
          .sort()
          .at(-1) ?? null,
    },
    projects: projects ?? [],
    suggested,
  };
}
