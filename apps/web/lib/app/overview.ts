"use server";

import { requireUser } from "../auth/session";
import { docToText } from "@applyvue/core/documents";
import { getApplication, type AppDetail } from "../data/applications";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type Overview = Pick<
  AppDetail,
  "id" | "title" | "subtitle" | "stage" | "lostReason" | "fit" | "details" | "timeline" | "kind"
> & { text: string | null };

/** What the tracker's drawer shows for one application. */
export async function applicationOverview(id: string): Promise<Overview | null> {
  if (!UUID.test(id)) return null;
  const { supabase } = await requireUser();
  const app = await getApplication(supabase, id);
  if (!app) return null;
  return {
    id: app.id,
    title: app.title,
    subtitle: app.subtitle,
    stage: app.stage,
    lostReason: app.lostReason,
    kind: app.kind,
    fit: app.fit,
    details: app.details,
    timeline: app.timeline,
    // The proposal as edited, else the newest AI draft.
    text: app.proposal
      ? docToText(app.proposal.content)
      : (app.drafts.at(-1)?.content.body ?? null),
  };
}
