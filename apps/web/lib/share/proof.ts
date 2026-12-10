import "server-only";
import { z } from "zod";
import { supabaseAdmin } from "../supabase/admin";
import { TOKEN, tokenHash } from "./tokens";

/** Long enough for someone reading slowly; the page asks again on the next load. */
const IMAGE_SECONDS = 3600;

const pageSchema = z.object({
  link_id: z.string(),
  workspace_id: z.string(),
  job_title: z.string().nullable(),
  company: z.string().nullable(),
  name: z.string().nullable(),
  headline: z.string().nullable(),
  skills: z.array(z.string()),
  accent: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  projects: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      built: z.string(),
      problem: z.string(),
      result: z.string(),
      role: z.string(),
      client: z.string(),
      period: z.string(),
      stack: z.array(z.string()),
      links: z.array(z.object({ label: z.string(), url: z.string() })).catch([]),
      image_paths: z.array(z.string()),
      reviews: z.array(
        z.object({
          author: z.string(),
          title: z.string().nullable(),
          body: z.string(),
          source: z.string(),
        }),
      ),
    }),
  ),
});

export interface ProofProject {
  id: string;
  title: string;
  built: string;
  problem: string;
  result: string;
  meta: string[];
  stack: string[];
  links: { label: string; url: string }[];
  images: string[];
  reviews: { author: string; title: string | null; body: string; source: string }[];
}

export interface ProofPage {
  linkId: string;
  jobTitle: string | null;
  company: string | null;
  name: string;
  headline: string | null;
  skills: string[];
  accent: string;
  projects: ProofProject[];
}

const httpOnly = (url: string) => /^https?:\/\//i.test(url);

/** What a link shows, or null for a token that is malformed, unknown, turned off or expired. */
export async function loadProofPage(token: string): Promise<ProofPage | null> {
  if (!TOKEN.test(token)) return null;
  const admin = supabaseAdmin();
  const { data, error } = await admin.rpc("proof_page", { p_token_hash: tokenHash(token) });
  if (error) throw new Error(`proof page: ${error.code}`);
  if (!data) return null;
  const page = pageSchema.parse(data);

  // Project images stay in the private bucket; the page gets links that expire.
  const paths = page.projects.flatMap((p) => p.image_paths);
  const signed = new Map<string, string>();
  if (paths.length) {
    const { data: urls } = await admin.storage
      .from("portfolio")
      .createSignedUrls(paths, IMAGE_SECONDS);
    for (const u of urls ?? []) if (u.path && u.signedUrl) signed.set(u.path, u.signedUrl);
  }

  return {
    linkId: page.link_id,
    jobTitle: page.job_title,
    company: page.company,
    name: page.name?.trim() || "Freelancer",
    headline: page.headline,
    skills: page.skills,
    accent: page.accent,
    projects: page.projects.map((p) => ({
      id: p.id,
      title: p.title,
      built: p.built,
      problem: p.problem,
      result: p.result,
      meta: [p.role, p.client, p.period].filter((v) => v.trim()),
      stack: p.stack,
      links: p.links.filter((l) => httpOnly(l.url)),
      images: p.image_paths.flatMap((path) => signed.get(path) ?? []),
      // Reviews always carry a source anyone can open; anything else is not shown.
      reviews: p.reviews.filter((r) => httpOnly(r.source)),
    })),
  };
}

export async function recordProofView(token: string, visitor: string, seconds: number) {
  if (!TOKEN.test(token)) return;
  const { error } = await supabaseAdmin().rpc("record_proof_view", {
    p_token_hash: tokenHash(token),
    p_visitor: visitor,
    p_seconds: Math.max(0, Math.min(Math.round(seconds), 1800)),
  });
  if (error) throw new Error(`proof view: ${error.code}`);
}
