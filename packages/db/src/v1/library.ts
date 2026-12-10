// Reading and writing the proof library (profile_facts and portfolio_items) for one workspace.
// Works with a user's client (row-level security applies) or the service client.
import {
  libraryToProfile,
  FACT_SECTIONS,
  type FactSection,
  type LibraryFact,
  type LibraryProject,
  type ProjectLink,
} from "@applyvue/core/library";
import { MAX_VOICE_SAMPLES, parseVoiceProfile, styleFromVoice } from "@applyvue/core/voice";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "./database.types.js";

type Db = SupabaseClient<Database>;
type FactRow = Database["public"]["Tables"]["profile_facts"]["Row"];
type ProjectRow = Database["public"]["Tables"]["portfolio_items"]["Row"];

export interface StoredFact extends LibraryFact {
  id: string;
  sourceId: string | null;
  updatedAt: string;
}

export interface StoredProject extends LibraryProject {
  id: string;
  position: number;
  imagePaths: string[];
  sourceId: string | null;
  updatedAt: string;
}

const isSection = (s: string): s is FactSection => (FACT_SECTIONS as readonly string[]).includes(s);

/** Links are JSON in the database; anything that is not {label, url} with an http(s) URL is dropped. */
export function parseLinks(value: Json): ProjectLink[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return [];
    const { label, url } = item;
    if (typeof url !== "string" || !/^https?:\/\//.test(url)) return [];
    return [{ label: typeof label === "string" && label ? label : "Link", url }];
  });
}

export function factFromRow(row: FactRow): StoredFact {
  return {
    id: row.id,
    key: row.key,
    section: isSection(row.section) ? row.section : "other",
    grouping: row.grouping,
    label: row.label,
    value: row.value,
    status: row.status,
    isPrivate: row.is_private,
    position: row.position,
    sourceId: row.source_id,
    updatedAt: row.updated_at,
  };
}

export function projectFromRow(row: ProjectRow): StoredProject {
  return {
    id: row.id,
    key: row.key ?? row.id,
    title: row.title,
    status: row.status,
    built: row.built,
    problem: row.problem,
    result: row.result,
    role: row.role,
    client: row.client,
    period: row.period,
    stack: row.stack,
    tags: row.tags,
    links: parseLinks(row.links),
    position: row.position,
    imagePaths: row.image_paths,
    sourceId: row.source_id,
    updatedAt: row.updated_at,
  };
}

export async function loadLibrary(
  db: Db,
  workspaceId: string,
): Promise<{ facts: StoredFact[]; projects: StoredProject[] }> {
  const [facts, projects] = await Promise.all([
    db
      .from("profile_facts")
      .select("*")
      .eq("workspace_id", workspaceId)
      .order("section")
      .order("position"),
    db
      .from("portfolio_items")
      .select("*")
      .eq("workspace_id", workspaceId)
      .order("position")
      .order("created_at"),
  ]);
  if (facts.error) throw new Error(`profile_facts read failed: ${facts.error.code}`);
  if (projects.error) throw new Error(`portfolio_items read failed: ${projects.error.code}`);
  return { facts: facts.data.map(factFromRow), projects: projects.data.map(projectFromRow) };
}

export function projectColumns(p: LibraryProject) {
  return {
    key: p.key,
    title: p.title,
    status: p.status,
    built: p.built,
    problem: p.problem,
    result: p.result,
    role: p.role,
    client: p.client,
    period: p.period,
    stack: p.stack,
    tags: p.tags,
    links: p.links.map(({ label, url }) => ({ label, url })),
  };
}

/**
 * Adds facts and projects that are not in the library yet, matched by key. Rows that exist are
 * left as they are, so running an import twice never overwrites edits made in the app.
 */
export async function importLibrary(
  db: Db,
  workspaceId: string,
  facts: LibraryFact[],
  projects: LibraryProject[],
): Promise<{ facts: number; projects: number }> {
  const factRows = facts.map((f) => ({
    workspace_id: workspaceId,
    key: f.key,
    section: f.section,
    grouping: f.grouping,
    label: f.label,
    value: f.value,
    status: f.status,
    is_private: f.isPrivate,
    position: f.position,
  }));
  const projectRows = projects.map((p, position) => ({
    workspace_id: workspaceId,
    position,
    ...projectColumns(p),
  }));
  const [addedFacts, addedProjects] = await Promise.all([
    factRows.length
      ? db
          .from("profile_facts")
          .upsert(factRows, { onConflict: "workspace_id,key", ignoreDuplicates: true })
          .select("id")
      : Promise.resolve({ data: [], error: null }),
    projectRows.length
      ? db
          .from("portfolio_items")
          .upsert(projectRows, { onConflict: "workspace_id,key", ignoreDuplicates: true })
          .select("id")
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (addedFacts.error) throw new Error(`profile_facts import failed: ${addedFacts.error.code}`);
  if (addedProjects.error)
    throw new Error(`portfolio_items import failed: ${addedProjects.error.code}`);
  return { facts: addedFacts.data.length, projects: addedProjects.data.length };
}

/**
 * Loads the drafter's view of the library for the workspace a Telegram chat is linked to.
 * Returns null when the chat is not linked or the library is still empty, so drafting falls back
 * to the profile files.
 */
export function libraryForChat(db: Db, chatId: number) {
  return async () => {
    const { data: link, error } = await db
      .from("telegram_links")
      .select("workspace_id")
      .eq("chat_id", chatId)
      .maybeSingle();
    if (error) throw new Error(`telegram_links lookup failed: ${error.code}`);
    if (!link) return null;
    const ws = link.workspace_id;
    const [{ facts, projects }, voice, samples] = await Promise.all([
      loadLibrary(db, ws),
      db.from("voice_profiles").select("profile, built_at").eq("workspace_id", ws).maybeSingle(),
      db
        .from("voice_samples")
        .select("channel, body")
        .eq("workspace_id", ws)
        .order("created_at", { ascending: false })
        .limit(MAX_VOICE_SAMPLES),
    ]);
    if (voice.error) throw new Error(`voice_profiles lookup failed: ${voice.error.code}`);
    if (samples.error) throw new Error(`voice_samples lookup failed: ${samples.error.code}`);
    // A profile counts once it has been built (then edited or not).
    const profile = voice.data?.built_at ? parseVoiceProfile(voice.data.profile) : null;
    return {
      ...libraryToProfile(facts, projects),
      hasProof: facts.length > 0 || projects.length > 0,
      style: profile ? styleFromVoice(profile, samples.data) : null,
      avoid: profile?.avoidPhrases ?? [],
    };
  };
}
