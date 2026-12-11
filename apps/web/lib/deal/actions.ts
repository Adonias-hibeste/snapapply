"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { newBlockId } from "@applyvue/core/documents";
import { CONTRACT_TEMPLATES, contractTemplate } from "@applyvue/core/deal/contract";
import { dealSchema } from "@applyvue/core/deal/deal";
import {
  budgetTemplate,
  dealDocSchema,
  timelineTemplate,
  type DealDoc,
} from "@applyvue/core/deal/document";
import { THEMES, type Theme } from "@applyvue/core/deal/render";
import { dealToJson, starterDeal } from "@applyvue/core/deal/starter";
import type { Json } from "@applyvue/db/v1/database.types";
import { requireUser } from "../auth/session";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** About twice the largest deal or document the database accepts. */
const MAX_JSON = 400_000;

export type SaveResult =
  { ok: true; version: number } | { ok: false; conflict?: boolean; retry?: boolean; error: string };

const CONFLICT = "This was changed in another tab or window. Reload to see the latest version.";

function parseJson(json: string): unknown {
  if (json.length > MAX_JSON) return null;
  try {
    return JSON.parse(json);
  } catch {
    return null;
  }
}

/** Today as YYYY-MM-DD in a time zone (UTC if it isn't a real one). */
function today(timezone: string | null | undefined): string {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: timezone ?? "UTC" }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

/**
 * Starts the deal pack from the job: the client, its budget and two milestones, plus a budget
 * and a timeline document from the templates. Opens it if it already exists.
 */
export async function startDealPack(applicationId: string): Promise<{ error: string }> {
  if (!UUID.test(applicationId)) return { error: "This application no longer exists." };
  const { supabase, user } = await requireUser();
  const [{ data: app }, { data: profile }, { data: last }] = await Promise.all([
    supabase
      .from("applications")
      .select(
        "id, job:jobs!inner(title, company, extraction, budget_type, budget_min_minor, budget_max_minor, budget_currency)",
      )
      .eq("id", applicationId)
      .maybeSingle(),
    supabase
      .from("profiles")
      .select("currency, hourly_rate_minor, timezone, display_name")
      .eq("user_id", user.id)
      .maybeSingle(),
    // The newest deal's payment instructions, so the user writes them once.
    supabase
      .from("deal_packs")
      .select("instructions:data->payment->>instructions")
      .not("data->payment->>instructions", "is", null)
      .neq("data->payment->>instructions", "")
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);
  if (!app) return { error: "This application no longer exists." };
  const contact = (app.job.extraction as { contact?: unknown } | null)?.contact;
  const deal = starterDeal({
    contact: typeof contact === "string" ? contact : null,
    company: app.job.company,
    title: app.job.title,
    budget: {
      type: app.job.budget_type,
      minMinor: app.job.budget_min_minor,
      maxMinor: app.job.budget_max_minor,
      currency: app.job.budget_currency,
    },
    profile: {
      currency: profile?.currency ?? null,
      hourlyRateMinor: profile?.hourly_rate_minor ?? null,
      name: profile?.display_name ?? null,
    },
    today: today(profile?.timezone),
    newId: newBlockId,
    // The typed select says string; a deal without instructions gives null.
    paymentInstructions: (last?.instructions as string | null | undefined) ?? null,
  });
  const { error } = await supabase.rpc("start_deal_pack", {
    p_application_id: applicationId,
    p_data: dealToJson(deal) as Json,
    p_budget: budgetTemplate(newBlockId) as unknown as Json,
    p_timeline: timelineTemplate(newBlockId) as unknown as Json,
  });
  if (error) return { error: "Couldn't start the deal pack. Try again." };
  revalidatePath(`/app/applications/${applicationId}`);
  redirect(`/app/applications/${applicationId}/deal`);
}

/** Autosave of the deal's data and theme. Needs the version it started from. */
export async function saveDealPack(
  dealPackId: string,
  baseVersion: number,
  theme: string,
  json: string,
): Promise<SaveResult> {
  if (!UUID.test(dealPackId) || !Number.isInteger(baseVersion)) {
    return { ok: false, error: "This deal pack no longer exists." };
  }
  if (!(THEMES as readonly string[]).includes(theme)) return { ok: false, error: "Pick a theme." };
  const deal = dealSchema.safeParse(parseJson(json));
  if (!deal.success)
    return { ok: false, error: "Couldn't save these details. Check them and try again." };
  const { supabase } = await requireUser();
  const { data, error } = await supabase.rpc("save_deal_pack", {
    p_deal_pack_id: dealPackId,
    p_base_version: baseVersion,
    p_theme: theme as Theme,
    p_data: dealToJson(deal.data) as Json,
  });
  if (error?.code === "40001") return { ok: false, conflict: true, error: CONFLICT };
  if (error) return { ok: false, retry: true, error: "Couldn't save. Retrying." };
  return { ok: true, version: data };
}

/** Adds the contract from a template. Returns the one that is there if it already exists. */
export async function startContract(
  applicationId: string,
  template: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!UUID.test(applicationId)) return { ok: false, error: "This deal pack no longer exists." };
  const picked = CONTRACT_TEMPLATES.find((t) => t === template);
  if (!picked) return { ok: false, error: "Pick a template." };
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("add_deal_document", {
    p_application_id: applicationId,
    p_kind: "contract",
    p_content: contractTemplate(picked, newBlockId) as unknown as Json,
  });
  if (error) return { ok: false, error: "Couldn't start the contract. Try again." };
  revalidatePath(`/app/applications/${applicationId}/deal`);
  return { ok: true };
}

/** Autosave of a budget, timeline or contract document. */
export async function saveDealDocument(
  documentId: string,
  baseVersion: number,
  json: string,
): Promise<SaveResult> {
  if (!UUID.test(documentId) || !Number.isInteger(baseVersion)) {
    return { ok: false, error: "This document no longer exists." };
  }
  const doc = dealDocSchema.safeParse(parseJson(json));
  if (!doc.success) {
    // Paths and codes only: never the user's text.
    console.warn(
      "deal document save refused",
      doc.error.issues.slice(0, 5).map((i) => `${i.path.join(".")}: ${i.code}`),
    );
    return { ok: false, error: "Couldn't save this text. Reload and try again." };
  }
  const { supabase } = await requireUser();
  // Only deal documents: the proposal has its own, plainer rules.
  const { data: row } = await supabase
    .from("documents")
    .select("kind")
    .eq("id", documentId)
    .in("kind", ["budget", "timeline", "contract"])
    .maybeSingle();
  if (!row) return { ok: false, error: "This document no longer exists." };
  const { data, error } = await supabase.rpc("save_document", {
    p_document_id: documentId,
    p_base_version: baseVersion,
    p_subject: "",
    p_content: doc.data as unknown as Json,
  });
  if (error?.code === "40001") return { ok: false, conflict: true, error: CONFLICT };
  if (error) return { ok: false, retry: true, error: "Couldn't save. Retrying." };
  return { ok: true, version: data };
}

/** Puts an earlier version of a deal document back as the newest; the history stays. */
export async function restoreDealDocument(
  applicationId: string,
  versionId: string,
  baseVersion: number,
): Promise<{ ok: true; version: number; content: DealDoc } | { ok: false; error: string }> {
  if (!UUID.test(applicationId) || !UUID.test(versionId) || !Number.isInteger(baseVersion)) {
    return { ok: false, error: "That version no longer exists." };
  }
  const { supabase } = await requireUser();
  const { data: version, error } = await supabase.rpc("restore_document_version", {
    p_version_id: versionId,
    p_base_version: baseVersion,
  });
  if (error?.code === "40001") return { ok: false, error: CONFLICT };
  if (error) return { ok: false, error: "Couldn't restore that version. Try again." };
  const { data: row } = await supabase
    .from("document_versions")
    .select("content")
    .eq("id", versionId)
    .maybeSingle();
  const content = dealDocSchema.safeParse(row?.content);
  revalidatePath(`/app/applications/${applicationId}/deal`);
  if (!content.success) return { ok: false, error: "Restored. Reload to see it." };
  return { ok: true, version, content: content.data };
}
