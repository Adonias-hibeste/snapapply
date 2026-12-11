import "server-only";
// The client's view of a deal (M5 step 7), read by token with the secret key. The client never
// signs in; the token is the only key, and only its hash is in the database.
import { headers } from "next/headers";
import { z } from "zod";
import { dealSchema, type Deal } from "@applyvue/core/deal/deal";
import { dealDocSchema, type DealDoc } from "@applyvue/core/deal/document";
import { DEAL_DOC_KINDS, type DealDocKind } from "@applyvue/core/deal/ops";
import { THEMES, type Theme } from "@applyvue/core/deal/render";
import { env } from "../env";
import { TOKEN, tokenHash, visitorId } from "../share/tokens";
import { supabaseAdmin } from "../supabase/admin";

const viewSchema = z.object({
  link_id: z.string(),
  send_id: z.string(),
  n: z.number(),
  theme: z.string(),
  data: z.unknown(),
  documents: z.record(z.string(), z.unknown()),
  client_addons: z.array(z.string()).nullable(),
  accepted_at: z.string().nullable(),
  accepted_name: z.string().nullable(),
  accepted_addons: z.array(z.string()).nullable(),
  frozen: z.boolean().default(false),
  sha256: z.string().nullable().default(null),
  completed_at: z.string().nullable().default(null),
  deposit_received_at: z.string().nullable().default(null),
  payment_instructions: z.string().default(""),
  pdf_ready: z.boolean().nullable().default(false),
  signatures: z
    .array(
      z.object({
        party: z.enum(["client", "freelancer"]),
        name: z.string(),
        method: z.enum(["typed", "drawn"]),
        drawing: z.string().nullable(),
        signed_at: z.string(),
      }),
    )
    .default([]),
  job_title: z.string().nullable(),
  company: z.string().nullable(),
  name: z.string().nullable(),
  comments: z.array(
    z.object({
      id: z.string(),
      doc_kind: z.string().nullable(),
      author_name: z.string(),
      body: z.string(),
      created_at: z.string(),
      resolved: z.boolean().default(false),
    }),
  ),
});

export interface ClientComment {
  id: string;
  docKind: DealDocKind | null;
  authorName: string;
  body: string;
  createdAt: string;
  resolved: boolean;
}

export interface ShownSignature {
  party: "client" | "freelancer";
  name: string;
  method: "typed" | "drawn";
  drawing: string | null;
  signedAt: string;
}

export interface DealView {
  linkId: string;
  sendId: string;
  n: number;
  theme: Theme;
  deal: Deal;
  documents: { kind: DealDocKind; content: DealDoc }[];
  /** Add-ons ticked now: the client's picks, or the freelancer's defaults. */
  addons: string[];
  accepted: { at: string; name: string } | null;
  /** A version with a contract is accepted by signing it. */
  hasContract: boolean;
  /** Signed by someone, so its documents and add-ons are fixed. */
  frozen: boolean;
  sha256: string | null;
  completedAt: string | null;
  /** Marked received by the freelancer (M5 step 10). */
  depositReceivedAt: string | null;
  /** How to pay, from the live deal pack (D73). */
  paymentInstructions: string;
  /** The signed PDF can be downloaded (M5 step 11). */
  pdfReady: boolean;
  signatures: ShownSignature[];
  jobTitle: string | null;
  company: string | null;
  name: string;
  comments: ClientComment[];
}

export async function loadDealView(token: string): Promise<DealView | null> {
  if (!TOKEN.test(token)) return null;
  const { data, error } = await supabaseAdmin().rpc("deal_view", {
    p_token_hash: tokenHash(token),
  });
  if (error) throw new Error(`deal view: ${error.code}`);
  if (!data) return null;
  const v = viewSchema.parse(data);
  const deal = dealSchema.parse(v.data);
  const documents = DEAL_DOC_KINDS.flatMap((kind) => {
    const d = dealDocSchema.safeParse(v.documents[kind]);
    return d.success ? [{ kind, content: d.data }] : [];
  });
  const defaults = deal.items.filter((i) => i.optional && i.selected).map((i) => i.id);
  return {
    linkId: v.link_id,
    sendId: v.send_id,
    n: v.n,
    theme: (THEMES as readonly string[]).includes(v.theme) ? (v.theme as Theme) : "plain",
    deal,
    documents,
    addons: v.accepted_addons ?? v.client_addons ?? defaults,
    accepted:
      v.accepted_at && v.accepted_name ? { at: v.accepted_at, name: v.accepted_name } : null,
    hasContract: documents.some((d) => d.kind === "contract"),
    frozen: v.frozen,
    sha256: v.sha256,
    completedAt: v.completed_at,
    depositReceivedAt: v.deposit_received_at,
    paymentInstructions: v.payment_instructions,
    pdfReady: v.pdf_ready === true,
    signatures: v.signatures.map((x) => ({
      party: x.party,
      name: x.name,
      method: x.method,
      drawing: x.drawing,
      signedAt: x.signed_at,
    })),
    jobTitle: v.job_title,
    company: v.company,
    name: v.name?.trim() || "Freelancer",
    comments: v.comments.map((c) => ({
      id: c.id,
      docKind: DEAL_DOC_KINDS.find((k) => k === c.doc_kind) ?? null,
      authorName: c.author_name,
      body: c.body,
      createdAt: c.created_at,
      resolved: c.resolved,
    })),
  };
}

/** The visitor for this request: a keyed hash of address and browser, as for proof pages. */
export async function currentVisitor(): Promise<string> {
  const { ip, userAgent } = await requestInfo();
  return visitorId(env.shareSecret(), ip ?? "unknown", userAgent ?? "");
}

const IP = /^[0-9a-fA-F.:]{2,45}$/;

/**
 * This request's address (first x-forwarded-for entry, set by the host) and browser, kept with a
 * signature as evidence. An address that doesn't look like one is not stored.
 */
export async function requestInfo(): Promise<{ ip: string | null; userAgent: string | null }> {
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? h.get("x-real-ip") ?? null;
  return {
    ip: ip && IP.test(ip) ? ip : null,
    userAgent: h.get("user-agent")?.slice(0, 400) ?? null,
  };
}

// Client actions, called by app/d/[token]/actions.ts after it checks the input. Each returns the
// database's error code, if any, for that file to put into words.
const code = (error: { code?: string } | null) => (error ? (error.code ?? "unknown") : null);

export async function clientSetAddons(token: string, sendId: string, addons: string[]) {
  const { error } = await supabaseAdmin().rpc("client_set_addons", {
    p_token_hash: tokenHash(token),
    p_send_id: sendId,
    p_addons: addons,
  });
  return code(error);
}

export async function clientAddComment(
  token: string,
  sendId: string,
  docKind: DealDocKind | null,
  name: string,
  body: string,
) {
  const { error } = await supabaseAdmin().rpc("client_add_comment", {
    p_token_hash: tokenHash(token),
    p_send_id: sendId,
    // The function takes null for a comment on the whole pack; the generated type doesn't say so.
    p_doc_kind: docKind as DealDocKind,
    p_author_name: name,
    p_body: body,
    p_visitor: await currentVisitor(),
  });
  return code(error);
}

export async function clientAccept(token: string, sendId: string, name: string, addons: string[]) {
  const { error } = await supabaseAdmin().rpc("client_accept_deal", {
    p_token_hash: tokenHash(token),
    p_send_id: sendId,
    p_name: name,
    p_addons: addons,
    p_visitor: await currentVisitor(),
  });
  return code(error);
}

export async function recordDealView(token: string, visitor: string, seconds: number) {
  if (!TOKEN.test(token)) return;
  const { error } = await supabaseAdmin().rpc("record_deal_view", {
    p_token_hash: tokenHash(token),
    p_visitor: visitor,
    p_seconds: Math.max(0, Math.min(Math.round(seconds), 1800)),
  });
  if (error) throw new Error(`deal view: ${error.code}`);
}

// ---- Signing (M5 step 9) ----

export async function clientRequestSignCode(
  token: string,
  sendId: string,
  email: string,
  codeHash: string,
) {
  const { ip } = await requestInfo();
  const { error } = await supabaseAdmin().rpc("client_request_sign_code", {
    p_token_hash: tokenHash(token),
    p_send_id: sendId,
    p_email: email,
    p_code_hash: codeHash,
    // The generated type says string; the function takes null for no address.
    p_ip: ip as string,
  });
  return code(error);
}

export interface ClientSignature {
  email: string;
  codeHash: string;
  name: string;
  method: "typed" | "drawn";
  drawing: string | null;
  consent: string;
  addons: string[];
  html: string;
}

/** "ok", "wrong_code" or "no_code"; or a database error code. */
export async function clientSign(token: string, sendId: string, s: ClientSignature) {
  const { ip, userAgent } = await requestInfo();
  const { data, error } = await supabaseAdmin().rpc("client_sign_deal", {
    p_token_hash: tokenHash(token),
    p_send_id: sendId,
    p_email: s.email,
    p_code_hash: s.codeHash,
    p_name: s.name,
    p_method: s.method,
    p_drawing: s.drawing as string,
    p_consent: s.consent,
    p_addons: s.addons,
    p_html: s.html,
    p_ip: ip as string,
    p_user_agent: userAgent as string,
  });
  if (error) return { status: null, error: error.code || "unknown" };
  return { status: data, error: null };
}

/** The signed record of the newest version on a link, or null if nobody has signed it. */
export async function loadSignedRecordByToken(token: string): Promise<unknown> {
  if (!TOKEN.test(token)) return null;
  const { data, error } = await supabaseAdmin().rpc("deal_signed_record", {
    p_token_hash: tokenHash(token),
  });
  if (error) throw new Error(`signed record: ${error.code}`);
  return data;
}

/** The signed PDF for the version on this link, as PostgREST sends bytea ("\x" and hex). */
export async function loadSignedPdfByToken(token: string): Promise<unknown> {
  if (!TOKEN.test(token)) return null;
  const { data, error } = await supabaseAdmin().rpc("deal_signed_pdf", {
    p_token_hash: tokenHash(token),
  });
  if (error) throw new Error(`signed pdf: ${error.code}`);
  return data;
}
