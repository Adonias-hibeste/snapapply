"use server";

import { revalidatePath } from "next/cache";
import { docFromText, docSchema, newBlockId, type Doc } from "@applyvue/core/documents";
import { requireUser } from "../auth/session";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_SUBJECT = 300;

export interface SavedDoc {
  id: string;
  version: number;
  subject: string | null;
  content: Doc;
  draftVersion: number | null;
}
export type DocResult =
  { ok: true; doc: SavedDoc } | { ok: false; conflict?: boolean; error: string };
export type SaveResult =
  { ok: true; version: number } | { ok: false; conflict?: boolean; retry?: boolean; error: string };

/** About twice the largest document the database accepts. */
const MAX_JSON = 400_000;

const CONFLICT =
  "This proposal was changed in another tab or window. Reload to see the latest version.";

/** Opens an AI draft version in the editor (the first time, or replacing the current text). */
export async function startProposal(
  applicationId: string,
  draftVersion: number,
): Promise<DocResult> {
  if (!UUID.test(applicationId) || !Number.isInteger(draftVersion)) {
    return { ok: false, error: "That draft no longer exists." };
  }
  const { supabase } = await requireUser();
  const { data: draft } = await supabase
    .from("drafts")
    .select("content")
    .eq("application_id", applicationId)
    .eq("version", draftVersion)
    .maybeSingle();
  const body = (draft?.content as { body?: unknown } | null)?.body;
  const subject = (draft?.content as { subject?: unknown } | null)?.subject;
  if (typeof body !== "string") return { ok: false, error: "That draft no longer exists." };

  const { data, error } = await supabase.rpc("start_proposal", {
    p_application_id: applicationId,
    p_draft_version: draftVersion,
    p_subject: typeof subject === "string" ? subject.slice(0, MAX_SUBJECT) : "",
    p_content: docFromText(body, newBlockId),
  });
  if (error) return { ok: false, error: "Couldn't open the editor. Try again." };
  revalidatePath(`/app/applications/${applicationId}`);
  return {
    ok: true,
    doc: {
      id: data.id,
      version: data.version,
      subject: data.subject,
      content: docSchema.parse(data.content),
      draftVersion: data.draft_version,
    },
  };
}

/**
 * Autosave. Needs the version the editor started from, so a stale tab never overwrites newer
 * text. Does not refresh the page, so the editor keeps its cursor. The document comes as a JSON
 * string: ProseMirror's attribute objects have no prototype, and React would not send them as
 * plain data.
 */
export async function saveProposal(
  documentId: string,
  baseVersion: number,
  subject: string | null,
  json: string,
): Promise<SaveResult> {
  if (!UUID.test(documentId) || !Number.isInteger(baseVersion)) {
    return { ok: false, error: "This proposal no longer exists." };
  }
  let content: unknown = null;
  try {
    if (json.length <= MAX_JSON) content = JSON.parse(json);
  } catch {
    content = null;
  }
  const doc = docSchema.safeParse(content);
  if (!doc.success) {
    // Paths and codes only: never the user's text.
    console.warn(
      "proposal save refused",
      doc.error.issues.slice(0, 5).map((i) => `${i.path.join(".")}: ${i.code}`),
    );
    return { ok: false, error: "Couldn't save this text. Reload and try again." };
  }
  const cleanSubject = subject?.replace(/\s+/g, " ").trim() ?? null;
  if (cleanSubject && cleanSubject.length > MAX_SUBJECT) {
    return { ok: false, error: "Keep the subject under 300 characters." };
  }
  const { supabase } = await requireUser();
  const { data, error } = await supabase.rpc("save_document", {
    p_document_id: documentId,
    p_base_version: baseVersion,
    p_subject: cleanSubject ?? "",
    p_content: doc.data,
  });
  if (error?.code === "40001") return { ok: false, conflict: true, error: CONFLICT };
  if (error) return { ok: false, retry: true, error: "Couldn't save. Retrying." };
  return { ok: true, version: data };
}

/** Saves an accepted AI change at once, as its own history entry labelled with what was asked. */
export async function saveAiEdit(
  documentId: string,
  baseVersion: number,
  subject: string | null,
  json: string,
  label: string,
): Promise<SaveResult> {
  if (!UUID.test(documentId) || !Number.isInteger(baseVersion)) {
    return { ok: false, error: "This proposal no longer exists." };
  }
  let content: unknown = null;
  try {
    if (json.length <= MAX_JSON) content = JSON.parse(json);
  } catch {
    content = null;
  }
  const doc = docSchema.safeParse(content);
  if (!doc.success)
    return { ok: false, error: "Couldn't save this change. Undo it and try again." };
  const { supabase } = await requireUser();
  const { data, error } = await supabase.rpc("save_ai_edit", {
    p_document_id: documentId,
    p_base_version: baseVersion,
    p_subject: subject?.replace(/\s+/g, " ").trim().slice(0, 300) ?? "",
    p_content: doc.data,
    p_label: label.slice(0, 120),
  });
  if (error?.code === "40001") return { ok: false, conflict: true, error: CONFLICT };
  if (error) return { ok: false, retry: true, error: "Couldn't save. Retrying." };
  return { ok: true, version: data };
}

/** Puts an earlier entry back as the newest version; the history before it stays. */
export async function restoreVersion(
  applicationId: string,
  versionId: string,
  baseVersion: number,
): Promise<DocResult> {
  if (!UUID.test(applicationId) || !UUID.test(versionId) || !Number.isInteger(baseVersion)) {
    return { ok: false, error: "That version no longer exists." };
  }
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("restore_document_version", {
    p_version_id: versionId,
    p_base_version: baseVersion,
  });
  if (error?.code === "40001") return { ok: false, conflict: true, error: CONFLICT };
  if (error) return { ok: false, error: "Couldn't restore that version. Try again." };
  const { data } = await supabase
    .from("documents")
    .select("id, version, subject, content, draft_version")
    .eq("application_id", applicationId)
    .eq("kind", "proposal")
    .single();
  revalidatePath(`/app/applications/${applicationId}`);
  if (!data) return { ok: false, error: "This proposal no longer exists." };
  return {
    ok: true,
    doc: {
      id: data.id,
      version: data.version,
      subject: data.subject,
      content: docSchema.parse(data.content),
      draftVersion: data.draft_version,
    },
  };
}
