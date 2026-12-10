"use server";

import { requireUser } from "../auth/session";
import { env } from "../env";
import { linkToken, tokenHash } from "./tokens";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_PROJECTS = 6;

export type LinkResult = { ok: true } | { ok: false; error: string };

const validIds = (ids: string[]) =>
  Array.isArray(ids) && ids.length <= MAX_PROJECTS && ids.every((id) => UUID.test(id));

/** Database refusals in words the user can act on. */
function refusal(code: string | undefined): string {
  if (code === "22023") return "Pick up to six Ready projects from your library.";
  if (code === "P0002") return "That link no longer exists. Reload the page.";
  return "That didn't work. Try again.";
}

/** Makes this application's proof link, replacing the one before. */
export async function createProofLink(
  applicationId: string,
  projectIds: string[],
): Promise<LinkResult> {
  if (!UUID.test(applicationId) || !validIds(projectIds)) {
    return { ok: false, error: refusal("22023") };
  }
  const { supabase } = await requireUser();
  // The id is chosen here so the token can be derived from it with the server's secret.
  const linkId = crypto.randomUUID();
  const { error } = await supabase.rpc("create_proof_link", {
    p_application_id: applicationId,
    p_link_id: linkId,
    p_token_hash: tokenHash(linkToken(env.shareSecret(), linkId)),
    p_project_ids: projectIds,
  });
  return error ? { ok: false, error: refusal(error.code) } : { ok: true };
}

/** Changes the projects a live link shows. The address stays the same. */
export async function setProofProjects(linkId: string, projectIds: string[]): Promise<LinkResult> {
  if (!UUID.test(linkId) || !validIds(projectIds)) return { ok: false, error: refusal("22023") };
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("set_proof_projects", {
    p_link_id: linkId,
    p_project_ids: projectIds,
  });
  return error ? { ok: false, error: refusal(error.code) } : { ok: true };
}

/** Turns a link off for good; anyone opening it sees "not available". */
export async function turnOffProofLink(linkId: string): Promise<LinkResult> {
  if (!UUID.test(linkId)) return { ok: false, error: refusal("P0002") };
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("revoke_share_link", { p_link_id: linkId });
  return error ? { ok: false, error: refusal(error.code) } : { ok: true };
}
