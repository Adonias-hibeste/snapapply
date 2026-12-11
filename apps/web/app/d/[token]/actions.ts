"use server";

// What the client can do on a deal link: pick add-ons, comment, accept. The token is checked by
// the database on every call; a version that is no longer the newest is refused, so the client
// never accepts something other than what the freelancer last shared.
import { DEAL_DOC_KINDS } from "@applyvue/core/deal/ops";
import { clientAccept, clientAddComment, clientSetAddons } from "@/lib/deal/client";
import { TOKEN } from "@/lib/share/tokens";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ID = /^[\w-]{1,64}$/;

export type ClientResult = { ok: true } | { ok: false; error: string; reload?: boolean };

function refusal(code: string | null | undefined): ClientResult {
  if (code === "40001")
    return {
      ok: false,
      reload: true,
      error: "There's a newer version of this proposal. Reload to see it.",
    };
  if (code === "55000")
    return { ok: false, reload: true, error: "This proposal has already been accepted." };
  if (code === "54000")
    return { ok: false, error: "That's a lot of comments for now. Try again in an hour." };
  return { ok: false, error: "That didn't work. Try again." };
}

const validAddons = (ids: unknown): ids is string[] =>
  Array.isArray(ids) &&
  ids.length <= 100 &&
  ids.every((id) => typeof id === "string" && ID.test(id));

export async function setAddons(
  token: string,
  sendId: string,
  addons: string[],
): Promise<ClientResult> {
  if (!TOKEN.test(token) || !UUID.test(sendId) || !validAddons(addons)) return refusal(undefined);
  const failed = await clientSetAddons(token, sendId, addons);
  return failed ? refusal(failed) : { ok: true };
}

export async function addComment(
  token: string,
  sendId: string,
  docKind: string | null,
  name: string,
  body: string,
): Promise<ClientResult> {
  const kind = DEAL_DOC_KINDS.find((k) => k === docKind) ?? null;
  const author = name.trim();
  const text = body.trim();
  if (!TOKEN.test(token) || !UUID.test(sendId)) return refusal(undefined);
  if (!author || author.length > 120)
    return { ok: false, error: "Add your name (up to 120 characters)." };
  if (!text || text.length > 2000)
    return { ok: false, error: "Write a comment of up to 2000 characters." };
  const failed = await clientAddComment(token, sendId, kind, author, text);
  return failed ? refusal(failed) : { ok: true };
}

export async function acceptDeal(
  token: string,
  sendId: string,
  name: string,
  addons: string[],
): Promise<ClientResult> {
  const who = name.trim();
  if (!TOKEN.test(token) || !UUID.test(sendId) || !validAddons(addons)) return refusal(undefined);
  if (!who || who.length > 120) return { ok: false, error: "Type your full name to accept." };
  const failed = await clientAccept(token, sendId, who, addons);
  return failed ? refusal(failed) : { ok: true };
}
