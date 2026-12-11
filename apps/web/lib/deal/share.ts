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
import { CONSENT_TEXT, DRAWING, withAddons } from "@applyvue/core/deal/sign";
import { requireUser } from "../auth/session";
import { requestInfo } from "./client";
import { packetFor, parseSigned, sendSignedCopies } from "./signed";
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

/**
 * Signs the newest shared version as the freelancer. Being signed in is the proof of who signs
 * (D72); the server renders what is signed from the stored version and the client's add-ons.
 */
export async function signAsFreelancer(
  applicationId: string,
  sendId: string,
  input: { name: string; method: "typed" | "drawn"; drawing: string | null },
): Promise<{ ok: true } | { ok: false; error: string }> {
  const name = input.name.trim();
  if (!UUID.test(applicationId) || !UUID.test(sendId)) {
    return { ok: false, error: "That version no longer exists." };
  }
  if (!name || name.length > 120) return { ok: false, error: "Type your full name." };
  const drawing = input.method === "drawn" ? input.drawing : null;
  if (input.method === "drawn" && (!drawing || !DRAWING.test(drawing) || drawing.length > 20_000)) {
    return { ok: false, error: "Draw your signature, or type it instead." };
  }
  const { supabase } = await requireUser();
  const [{ data: v }, { data: app }, { data: pack }] = await Promise.all([
    supabase
      .from("deal_sends")
      .select("data, documents, theme, client_addons")
      .eq("id", sendId)
      .eq("application_id", applicationId)
      .maybeSingle(),
    supabase
      .from("applications")
      .select("job:jobs!inner(title, company)")
      .eq("id", applicationId)
      .maybeSingle(),
    // How to pay comes from the live deal pack, not the version (D73).
    supabase
      .from("deal_packs")
      .select("instructions:data->payment->>instructions")
      .eq("application_id", applicationId)
      .maybeSingle(),
  ]);
  if (!v || !app) return { ok: false, error: "That version no longer exists." };
  const deal = dealSchema.safeParse(v.data);
  if (!deal.success) return { ok: false, error: "Couldn't read this version." };
  const addons =
    v.client_addons ?? deal.data.items.filter((i) => i.optional && i.selected).map((i) => i.id);
  const html = packetFor({
    data: v.data,
    documents: v.documents,
    theme: v.theme,
    jobTitle: app.job.title,
    company: app.job.company,
    addons,
  });
  const { ip, userAgent } = await requestInfo();
  const { error } = await supabase.rpc("freelancer_sign_deal", {
    p_send_id: sendId,
    p_name: name,
    p_method: input.method,
    // The generated types say string; the function takes null for these.
    p_drawing: drawing as string,
    p_consent: CONSENT_TEXT,
    p_html: html,
    p_ip: ip as string,
    p_user_agent: userAgent as string,
  });
  if (error) {
    if (error.code === "40001") return { ok: false, error: "A newer version was shared. Reload." };
    if (error.code === "55000")
      return { ok: false, error: "You have already signed this version." };
    return { ok: false, error: "That didn't work. Try again." };
  }
  const { data: record } = await supabase.rpc("my_signed_record", { p_send_id: sendId });
  const signed = parseSigned(record);
  if (signed?.record.completedAt)
    await sendSignedCopies(signed, name, {
      ...withAddons(deal.data, addons),
      // The typed select says string; a deal without instructions gives null.
      payment: { instructions: (pack?.instructions as string | null | undefined) ?? "" },
    });
  revalidatePath(`/app/applications/${applicationId}/deal`);
  return { ok: true };
}

/** Marks the deposit of an agreed version received, or undoes that (M5 step 10). */
export async function markDepositReceived(
  applicationId: string,
  sendId: string,
  received: boolean,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!UUID.test(applicationId) || !UUID.test(sendId)) {
    return { ok: false, error: "That version no longer exists." };
  }
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("mark_deposit_received", {
    p_send_id: sendId,
    p_received: received,
  });
  if (error) {
    if (error.code === "55000") {
      return { ok: false, error: "The client hasn't accepted or signed this version yet." };
    }
    return { ok: false, error: "That didn't work. Try again." };
  }
  revalidatePath(`/app/applications/${applicationId}/deal`);
  return { ok: true };
}
