"use server";

// What the client can do on a deal link: pick add-ons, comment, accept. The token is checked by
// the database on every call; a version that is no longer the newest is refused, so the client
// never accepts something other than what the freelancer last shared.
import { linkIsDemo } from "@/lib/demo/links";
import { DEAL_DOC_KINDS } from "@applyvue/core/deal/ops";
import { CONSENT_TEXT, DRAWING, signedPacket } from "@applyvue/core/deal/sign";
import { escapeHtml } from "@applyvue/core/mail";
import {
  clientAccept,
  clientAddComment,
  clientRequestSignCode,
  clientSetAddons,
  clientSign,
  loadDealView,
} from "@/lib/deal/client";
import { titleFor } from "@/lib/deal/signed";
import { env } from "@/lib/env";
import { mailer } from "@/lib/mail/mailer";
import { CODE, EMAIL, TOKEN, signCode, signCodeHash } from "@/lib/share/tokens";
import { SLOW_DOWN, clientIp, withinLimit } from "@/lib/security/rate";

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
  if (code === "54000") return { ok: false, error: "That's a lot for now. Try again in an hour." };
  return { ok: false, error: "That didn't work. Try again." };
}

/** Every client action counts against the sender's address, across all deal links. */
const throttled = async (): Promise<ClientResult | null> =>
  (await withinLimit("public_ip", await clientIp())) ? null : { ok: false, error: SLOW_DOWN };

const validAddons = (ids: unknown): ids is string[] =>
  Array.isArray(ids) &&
  ids.length <= 100 &&
  ids.every((id) => typeof id === "string" && ID.test(id));

export async function setAddons(
  token: string,
  sendId: string,
  addons: string[],
): Promise<ClientResult> {
  const slow = await throttled();
  if (slow) return slow;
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
  const slow = await throttled();
  if (slow) return slow;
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
  const slow = await throttled();
  if (slow) return slow;
  const who = name.trim();
  if (!TOKEN.test(token) || !UUID.test(sendId) || !validAddons(addons)) return refusal(undefined);
  if (!who || who.length > 120) return { ok: false, error: "Type your full name to accept." };
  const failed = await clientAccept(token, sendId, who, addons);
  return failed ? refusal(failed) : { ok: true };
}

// ---- Signing (M5 step 9) ----

/** Emails a 6-digit code to the signer. Only its keyed hash is stored. */
export async function requestSignCode(
  token: string,
  sendId: string,
  email: string,
): Promise<ClientResult & { demoCode?: string }> {
  const slow = await throttled();
  if (slow) return slow;
  const mail = email.trim().toLowerCase();
  if (!TOKEN.test(token) || !UUID.test(sendId)) return refusal(undefined);
  if (!EMAIL.test(mail) || mail.length > 254)
    return { ok: false, error: "Check your email address." };
  const view = await loadDealView(token);
  if (!view || view.sendId !== sendId) return refusal("40001");
  const code = signCode();
  const failed = await clientRequestSignCode(
    token,
    sendId,
    mail,
    signCodeHash(env.shareSecret(), sendId, mail, code),
  );
  if (failed) return refusal(failed);
  // A deal from the public demo: nothing is emailed, the code goes back to the page (D88).
  if (await linkIsDemo(token)) return { ok: true, demoCode: code };
  const title = titleFor(view.jobTitle, view.company);
  const text = [
    `Your code to sign "${title}" from ${view.name} is ${code}.`,
    "",
    "It works for ten minutes. If you didn't ask for it, ignore this email: nothing is signed without the code.",
  ].join("\n");
  try {
    await mailer().send({
      fromName: "",
      to: mail,
      subject: `Your signing code: ${code}`,
      text,
      html: text
        .split("\n")
        .map((l) => (l ? `<p>${escapeHtml(l)}</p>` : ""))
        .join(""),
      idempotencyKey: `sign-code:${sendId}:${mail}:${code}`,
    });
  } catch {
    return { ok: false, error: "Couldn't send the code. Try again in a minute." };
  }
  return { ok: true };
}

export interface SignInput {
  email: string;
  code: string;
  name: string;
  method: "typed" | "drawn";
  drawing: string | null;
  addons: string[];
}

/** Signs with the code from the email. The server renders what is signed, never the browser. */
export async function signDeal(
  token: string,
  sendId: string,
  input: SignInput,
): Promise<ClientResult> {
  const slow = await throttled();
  if (slow) return slow;
  const mail = input.email.trim().toLowerCase();
  const name = input.name.trim();
  if (!TOKEN.test(token) || !UUID.test(sendId) || !validAddons(input.addons)) {
    return refusal(undefined);
  }
  if (!CODE.test(input.code.trim()))
    return { ok: false, error: "Type the 6-digit code from the email." };
  if (!name || name.length > 120) return { ok: false, error: "Type your full name." };
  if (!EMAIL.test(mail)) return { ok: false, error: "Check your email address." };
  const drawing = input.method === "drawn" ? input.drawing : null;
  if (input.method === "drawn" && (!drawing || !DRAWING.test(drawing) || drawing.length > 20_000)) {
    return { ok: false, error: "Draw your signature, or type it instead." };
  }

  const view = await loadDealView(token);
  if (!view || view.sendId !== sendId) return refusal("40001");
  const html = signedPacket({
    deal: view.deal,
    addons: input.addons,
    documents: view.documents,
    theme: view.theme,
    title: titleFor(view.jobTitle, view.company),
  });
  const r = await clientSign(token, sendId, {
    email: mail,
    codeHash: signCodeHash(env.shareSecret(), sendId, mail, input.code.trim()),
    name,
    method: input.method,
    drawing,
    consent: CONSENT_TEXT,
    addons: input.addons,
    html,
  });
  if (r.error) return refusal(r.error);
  if (r.status === "wrong_code")
    return { ok: false, error: "That code isn't right. Check the email and try again." };
  if (r.status !== "ok") {
    return {
      ok: false,
      error: "That code has expired or was used too many times. Send a new one.",
    };
  }
  // Signed by both: the worker makes the PDF and emails the copies (D74).
  return { ok: true };
}
