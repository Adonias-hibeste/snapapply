import { check } from "@applyvue/core/deal/checker";
import { dealSchema, type Deal } from "@applyvue/core/deal/deal";
import { dealDocSchema, docText, type DealDoc } from "@applyvue/core/deal/document";
import { THEMES, type Theme } from "@applyvue/core/deal/render";
import { dealToJson } from "@applyvue/core/deal/starter";
import type { supabaseServer } from "../supabase/server";

type Db = Awaited<ReturnType<typeof supabaseServer>>;

export const DEAL_DOC_KINDS = ["budget", "timeline", "contract"] as const;
export type DealDocKind = (typeof DEAL_DOC_KINDS)[number];

export interface DealHistoryEntry {
  id: string;
  version: number;
  source: "template" | "autosave" | "restore" | "ai_edit" | "draft";
  restoredFrom: number | null;
  createdAt: string;
  savedAt: string;
  text: string;
}

export interface DealDocument {
  id: string;
  kind: DealDocKind;
  version: number;
  content: DealDoc;
  history: DealHistoryEntry[];
}

export interface DealPage {
  applicationId: string;
  title: string;
  company: string | null;
  pack: {
    id: string;
    version: number;
    theme: Theme;
    /** The deal as JSON (bigints as strings), so it can be handed to the browser. */
    data: unknown;
  } | null;
  documents: DealDocument[];
  /** The user's display name, offered as the contract's "Your name". */
  profileName: string | null;
}

const HISTORY_SHOWN = 30;

/** The deal pack page: the application's name, the pack and its documents. Null if not found. */
export async function getDealPage(
  db: Db,
  applicationId: string,
  userId: string,
): Promise<DealPage | null> {
  const { data: app } = await db
    .from("applications")
    .select("id, job:jobs!inner(title, company)")
    .eq("id", applicationId)
    .maybeSingle();
  if (!app) return null;
  const [{ data: pack }, { data: docs }, { data: profile }] = await Promise.all([
    db
      .from("deal_packs")
      .select("id, version, theme, data")
      .eq("application_id", applicationId)
      .maybeSingle(),
    db
      .from("documents")
      .select(
        "id, kind, version, content, document_versions(id, version, source, restored_from, created_at, saved_at, content)",
      )
      .eq("application_id", applicationId)
      .in("kind", DEAL_DOC_KINDS),
    db.from("profiles").select("display_name").eq("user_id", userId).maybeSingle(),
  ]);
  const parsed = pack ? dealSchema.safeParse(pack.data) : null;
  const deal: Deal | null = parsed?.success ? parsed.data : null;
  const ctx = deal ? { deal, result: check(deal) } : null;

  const documents: DealDocument[] = [];
  for (const d of docs ?? []) {
    const content = dealDocSchema.safeParse(d.content);
    const kind = DEAL_DOC_KINDS.find((k) => k === d.kind);
    if (!content.success || !kind) continue;
    documents.push({
      id: d.id,
      kind,
      version: d.version,
      content: content.data,
      history: [...d.document_versions]
        .sort((a, b) => b.version - a.version)
        .slice(0, HISTORY_SHOWN)
        .map((v) => {
          const old = dealDocSchema.safeParse(v.content);
          return {
            id: v.id,
            version: v.version,
            source: v.source,
            restoredFrom: v.restored_from,
            createdAt: v.created_at,
            savedAt: v.saved_at,
            // Old text with today's values: the values live in the deal, not the document.
            text: old.success && ctx ? docText(old.data, ctx) : "",
          };
        }),
    });
  }
  documents.sort((a, b) => DEAL_DOC_KINDS.indexOf(a.kind) - DEAL_DOC_KINDS.indexOf(b.kind));

  return {
    applicationId: app.id,
    title: app.job.title ?? "Untitled job",
    company: app.job.company,
    pack:
      pack && deal
        ? {
            id: pack.id,
            version: pack.version,
            theme: (THEMES as readonly string[]).includes(pack.theme) ? pack.theme : "plain",
            data: dealToJson(deal),
          }
        : null,
    documents,
    profileName: profile?.display_name.trim() || null,
  };
}
