"use server";

// Sharing a deal pack with the client (M5 step 7). The deal and documents are read back from
// the database (what autosave stored), checked like a send, and saved as the client's newest
// version. A deal that doesn't add up, or has "[ADD: …]" values left, is not shared.
import { revalidatePath } from "next/cache";
import { check } from "@applyvue/core/deal/checker";
import { dealSchema } from "@applyvue/core/deal/deal";
import {
  dealDocSchema,
  missingIn,
  VARIABLE_LABELS,
  type DealDoc,
} from "@applyvue/core/deal/document";
import { DEAL_DOC_KINDS, type DealDocKind } from "@applyvue/core/deal/ops";
import { dealToJson } from "@applyvue/core/deal/starter";
import type { Json } from "@applyvue/db/v1/database.types";
import { requireUser } from "../auth/session";
import { env } from "../env";
import { linkToken, tokenHash } from "../share/tokens";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TITLES: Record<DealDocKind, string> = {
  budget: "Budget",
  timeline: "Timeline",
  contract: "Contract",
};

export type ShareResult = { ok: true; n: number } | { ok: false; error: string };

export async function shareDeal(applicationId: string): Promise<ShareResult> {
  if (!UUID.test(applicationId)) return { ok: false, error: "This deal pack no longer exists." };
  const { supabase } = await requireUser();
  const [{ data: pack }, { data: docs }] = await Promise.all([
    supabase
      .from("deal_packs")
      .select("theme, data")
      .eq("application_id", applicationId)
      .maybeSingle(),
    supabase
      .from("documents")
      .select("kind, content")
      .eq("application_id", applicationId)
      .in("kind", DEAL_DOC_KINDS),
  ]);
  const deal = dealSchema.safeParse(pack?.data);
  if (!pack || !deal.success) return { ok: false, error: "This deal pack no longer exists." };

  const result = check(deal.data);
  const firstError = result.issues.find((i) => i.severity === "error");
  if (firstError) return { ok: false, error: `Fix this first: ${firstError.message}` };

  const documents: Partial<Record<DealDocKind, DealDoc>> = {};
  for (const d of docs ?? []) {
    const kind = DEAL_DOC_KINDS.find((k) => k === d.kind);
    const content = dealDocSchema.safeParse(d.content);
    if (!kind || !content.success)
      return { ok: false, error: "Couldn't read a document. Reload and try again." };
    const missing = missingIn(content.data, { deal: deal.data, result });
    if (missing[0]) {
      return {
        ok: false,
        error: `Fill this in first: ${TITLES[kind]}, ${VARIABLE_LABELS[missing[0]].toLowerCase()}.`,
      };
    }
    documents[kind] = content.data;
  }
  if (!Object.keys(documents).length) return { ok: false, error: "There is nothing to share yet." };

  // Used only if there is no live link yet; the database keeps the one that exists.
  const linkId = crypto.randomUUID();
  const { data, error } = await supabase.rpc("publish_deal", {
    p_application_id: applicationId,
    p_link_id: linkId,
    p_token_hash: tokenHash(linkToken(env.shareSecret(), linkId, "deal")),
    p_theme: pack.theme,
    p_data: dealToJson(deal.data) as Json,
    p_documents: documents as unknown as Json,
  });
  if (error) return { ok: false, error: "Couldn't share it. Try again." };
  revalidatePath(`/app/applications/${applicationId}/deal`);
  return { ok: true, n: Number((data as { n?: unknown } | null)?.n ?? 1) };
}

/** Turns the client's link off. Sharing again later makes a new address. */
export async function turnOffDealLink(
  applicationId: string,
  linkId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!UUID.test(applicationId) || !UUID.test(linkId))
    return { ok: false, error: "That link no longer exists." };
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("revoke_share_link", { p_link_id: linkId });
  if (error) return { ok: false, error: "That didn't work. Try again." };
  revalidatePath(`/app/applications/${applicationId}/deal`);
  return { ok: true };
}

/** Marks a client comment resolved, or opens it again. The client's page shows which. */
export async function resolveDealComment(
  applicationId: string,
  commentId: string,
  resolved: boolean,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!UUID.test(applicationId) || !UUID.test(commentId)) {
    return { ok: false, error: "That comment no longer exists." };
  }
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("resolve_deal_comment", {
    p_comment_id: commentId,
    p_resolved: resolved,
  });
  if (error) return { ok: false, error: "That didn't work. Try again." };
  revalidatePath(`/app/applications/${applicationId}/deal`);
  return { ok: true };
}
