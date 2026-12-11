import "server-only";
// Signed deals (M5 step 9): the record of a signed version, the HTML both parties sign, and the
// signed copies sent by email once both have signed.
import { z } from "zod";
import { dealSchema, type Deal } from "@applyvue/core/deal/deal";
import { dealDocSchema } from "@applyvue/core/deal/document";
import { DEAL_DOC_KINDS } from "@applyvue/core/deal/ops";
import { THEMES, type Theme } from "@applyvue/core/deal/render";
import {
  certificateHtml,
  payLines,
  signedPacket,
  type SignedRecord,
} from "@applyvue/core/deal/sign";
import { escapeHtml } from "@applyvue/core/mail";
import { mailer } from "../mail/mailer";

const recordSchema = z.object({
  send_id: z.string(),
  n: z.number(),
  job_title: z.string().nullable(),
  company: z.string().nullable(),
  html: z.string(),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  frozen_at: z.string(),
  completed_at: z.string().nullable(),
  signatures: z.array(
    z.object({
      party: z.enum(["client", "freelancer"]),
      name: z.string(),
      email: z.string(),
      method: z.enum(["typed", "drawn"]),
      drawing: z.string().nullable(),
      consent: z.string(),
      signed_at: z.string(),
      ip: z.string().nullable(),
      user_agent: z.string().nullable(),
      code_verified_at: z.string().nullable(),
    }),
  ),
  codes: z.array(
    z.object({ email: z.string(), sent_at: z.string(), used_at: z.string().nullable() }),
  ),
});

export interface Signed {
  sendId: string;
  /** The frozen documents, byte for byte what was hashed. */
  html: string;
  record: SignedRecord;
}

export const titleFor = (jobTitle: string | null, company: string | null) => {
  const t = jobTitle ?? "Proposal";
  return company && !t.toLowerCase().includes(company.toLowerCase()) ? `${t} for ${company}` : t;
};

/** A signed record as returned by the database, checked. */
export function parseSigned(data: unknown): Signed | null {
  if (!data) return null;
  const r = recordSchema.parse(data);
  return {
    sendId: r.send_id,
    html: r.html,
    record: {
      title: titleFor(r.job_title, r.company),
      version: r.n,
      sha256: r.sha256,
      frozenAt: r.frozen_at,
      completedAt: r.completed_at,
      signatures: r.signatures.map((s) => ({
        party: s.party,
        name: s.name,
        email: s.email,
        method: s.method,
        drawing: s.drawing,
        consent: s.consent,
        signedAt: s.signed_at,
        ip: s.ip,
        userAgent: s.user_agent,
        codeVerifiedAt: s.code_verified_at,
      })),
      codes: r.codes.map((c) => ({ email: c.email, sentAt: c.sent_at, usedAt: c.used_at })),
    },
  };
}

export const SIGNED_FILES = {
  documents: "signed-documents.html",
  certificate: "signature-certificate.html",
} as const;
export type SignedFile = keyof typeof SIGNED_FILES;

/** A download of one of the two files. */
export function signedFileResponse(signed: Signed, file: SignedFile): Response {
  const body = file === "documents" ? signed.html : certificateHtml(signed.record);
  const name = `v${String(signed.record.version)}-${SIGNED_FILES[file]}`;
  return new Response(body, {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "content-disposition": `attachment; filename="${name}"`,
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
    },
  });
}

/** The HTML to sign for a stored version, with the add-ons given. */
export function packetFor(version: {
  data: unknown;
  documents: unknown;
  theme: string;
  jobTitle: string | null;
  company: string | null;
  addons: readonly string[];
}): string {
  const deal = dealSchema.parse(version.data);
  const docs = (version.documents ?? {}) as Record<string, unknown>;
  const documents = DEAL_DOC_KINDS.flatMap((kind) => {
    const d = dealDocSchema.safeParse(docs[kind]);
    return d.success ? [{ kind, content: d.data }] : [];
  });
  const theme: Theme = (THEMES as readonly string[]).includes(version.theme)
    ? (version.theme as Theme)
    : "plain";
  return signedPacket({
    deal,
    addons: version.addons,
    documents,
    theme,
    title: titleFor(version.jobTitle, version.company),
  });
}

/**
 * Sends each party their signed copy (the documents and the certificate) once both have signed.
 * The client's comes as "<freelancer> via Applyvue" with replies to the freelancer. A retry never
 * sends twice. Failures are logged by kind only; the copies can still be downloaded.
 */
export async function sendSignedCopies(
  signed: Signed,
  freelancerName: string,
  /** The deal as signed: the client's email says what is due and how to pay it. */
  deal: Deal,
): Promise<void> {
  const { record } = signed;
  if (!record.completedAt) return;
  const freelancer = record.signatures.find((s) => s.party === "freelancer");
  const attachments = [
    { filename: SIGNED_FILES.documents, content: signed.html, contentType: "text/html" },
    {
      filename: SIGNED_FILES.certificate,
      content: certificateHtml(record),
      contentType: "text/html",
    },
  ];
  const m = mailer();
  for (const s of record.signatures) {
    const text = [
      `Hi ${s.name},`,
      "",
      `"${record.title}" (version ${String(record.version)}) is now signed by both parties.`,
      "Your signed copy is attached: the signed documents and a signature certificate with the SHA-256 that shows the documents were not changed.",
      "",
      "Keep both files.",
      ...(s.party === "client" ? payLines(deal, freelancerName) : []),
    ].join("\n");
    const html = text
      .split("\n")
      .map((l) => (l ? `<p>${escapeHtml(l)}</p>` : ""))
      .join("");
    try {
      await m.send({
        fromName: s.party === "client" ? freelancerName : "",
        to: s.email,
        replyTo: s.party === "client" ? freelancer?.email : undefined,
        subject: `Signed: ${record.title}`,
        text,
        html,
        idempotencyKey: `signed:${signed.sendId}:${s.party}`,
        attachments,
      });
    } catch (e) {
      console.warn("signed copy not sent", s.party, e instanceof Error ? e.name : "unknown");
    }
  }
}
