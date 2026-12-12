import "server-only";
import { check } from "@applyvue/core/deal/checker";
import { dealSchema, type Deal } from "@applyvue/core/deal/deal";
import { dealDocSchema, docText, type DealDoc } from "@applyvue/core/deal/document";
import { format } from "@applyvue/core/deal/money";
import { THEMES, type Theme } from "@applyvue/core/deal/render";
import { dueOnSigning, withAddons } from "@applyvue/core/deal/sign";
import type { PdfStatus } from "@applyvue/core/deal/signed";
import { dealToJson } from "@applyvue/core/deal/starter";
import { env } from "../env";
import { linkToken } from "../share/tokens";
import type { supabaseServer } from "../supabase/server";

type Db = Awaited<ReturnType<typeof supabaseServer>>;

/** The deposit of a shared version, with the add-ons the client picked (or the defaults). */
function depositDue(data: unknown, picked: string[] | null): string | null {
  const deal = dealSchema.safeParse(data);
  if (!deal.success) return null;
  const due = dueOnSigning(picked ? withAddons(deal.data, picked) : deal.data);
  return due.amount > 0n ? format(due) : null;
}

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
  share: DealShare | null;
}

export interface DealSendInfo {
  id: string;
  n: number;
  createdAt: string;
  acceptedAt: string | null;
  acceptedName: string | null;
  /** Add-ons the client ticked (or accepted with); null if they never changed one. */
  addons: string[] | null;
  /** Labels of the deal's add-ons in this version, by id. */
  addonLabels: Record<string, string>;
  /** Has a contract, so it is accepted by signing. */
  hasContract: boolean;
  frozenAt: string | null;
  completedAt: string | null;
  /** Due on signing for this version with the client's add-ons, formatted; null if nothing. */
  depositDue: string | null;
  depositReceivedAt: string | null;
  /** The signed PDF (M5 step 11): null before both sign. */
  pdfStatus: PdfStatus | null;
  signatures: { party: "client" | "freelancer"; name: string; email: string; signedAt: string }[];
}

export interface DealComment {
  id: string;
  sendN: number;
  docKind: DealDocKind | null;
  authorName: string;
  body: string;
  createdAt: string;
  resolved: boolean;
}

/** The client link, every version shared on it (newest first) and the client's comments. */
export interface DealShare {
  linkId: string;
  url: string;
  views: number;
  /** The link's end date, if the user set one (M5 step 12). */
  expiresAt: string | null;
  sends: DealSendInfo[];
  comments: DealComment[];
}

/** Ids and labels of a shared version's add-ons, read loosely: it is our own saved JSON. */
function addonLabels(data: unknown): Record<string, string> {
  const items = (data as { items?: unknown } | null)?.items;
  if (!Array.isArray(items)) return {};
  const out: Record<string, string> = {};
  for (const i of items as { id?: unknown; label?: unknown; optional?: unknown }[]) {
    if (i.optional === true && typeof i.id === "string")
      out[i.id] = typeof i.label === "string" ? i.label : "Add-on";
  }
  return out;
}

async function getDealShare(db: Db, applicationId: string): Promise<DealShare | null> {
  const { data: link } = await db
    .from("share_links")
    .select("id, expires_at, views(visits)")
    .eq("application_id", applicationId)
    .eq("kind", "deal")
    .is("revoked_at", null)
    .maybeSingle();
  if (!link) return null;
  const { data: sends } = await db
    .from("deal_sends")
    .select(
      "id, n, data, created_at, accepted_at, accepted_name, accepted_addons, client_addons, frozen_at, completed_at, deposit_received_at, pdf_status, contract:documents->contract->>type, deal_signatures(party, name, email, signed_at), deal_comments(id, doc_kind, author_name, body, created_at, resolved_at)",
    )
    .eq("share_link_id", link.id)
    .order("n", { ascending: false });
  const rows = sends ?? [];
  return {
    linkId: link.id,
    url: dealUrl(link.id),
    views: link.views.reduce((s, v) => s + v.visits, 0),
    expiresAt: link.expires_at,
    sends: rows.map((r) => ({
      id: r.id,
      n: r.n,
      createdAt: r.created_at,
      acceptedAt: r.accepted_at,
      acceptedName: r.accepted_name,
      addons: r.accepted_addons ?? r.client_addons,
      addonLabels: addonLabels(r.data),
      // The typed select says string; a version without a contract gives null.
      hasContract: (r.contract as string | null) !== null,
      frozenAt: r.frozen_at,
      completedAt: r.completed_at,
      depositDue: depositDue(r.data, r.accepted_addons ?? r.client_addons),
      depositReceivedAt: r.deposit_received_at,
      // The column is checked to these four values.
      pdfStatus: r.pdf_status as PdfStatus | null,
      signatures: r.deal_signatures.map((x) => ({
        party: x.party,
        name: x.name,
        email: x.email,
        signedAt: x.signed_at,
      })),
    })),
    comments: rows
      .flatMap((r) =>
        r.deal_comments.map((c) => ({
          id: c.id,
          sendN: r.n,
          docKind: DEAL_DOC_KINDS.find((k) => k === c.doc_kind) ?? null,
          authorName: c.author_name,
          body: c.body,
          createdAt: c.created_at,
          resolved: c.resolved_at !== null,
        })),
      )
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
  };
}

const HISTORY_SHOWN = 30;

/** The client's address for a deal link; the token is derived, never stored. */
export const dealUrl = (linkId: string) =>
  `${env.siteUrl()}/d/${linkToken(env.shareSecret(), linkId, "deal")}`;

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
  const [{ data: pack }, { data: docs }, { data: profile }, share] = await Promise.all([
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
    getDealShare(db, applicationId),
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
    share,
  };
}
