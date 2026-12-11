/**
 * A signed version's record as the database returns it, and the signed-copy emails (M5 steps 9
 * and 11). Shared by the web app (downloads) and the worker (PDF and emails).
 */
import { z } from "zod";
import { escapeHtml, type Mail, type MailAttachment } from "../mail.js";
import type { Deal } from "./deal.js";
import { certificateHtml, payLines, type SignedRecord } from "./sign.js";

const recordSchema = z.object({
  send_id: z.string(),
  n: z.number(),
  job_title: z.string().nullable(),
  company: z.string().nullable(),
  html: z.string(),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  frozen_at: z.string(),
  completed_at: z.string().nullable(),
  pdf_status: z.enum(["pending", "rendering", "ready", "failed"]).nullable().default(null),
  pdf_sha256: z
    .string()
    .regex(/^[0-9a-f]{64}$/)
    .nullable()
    .default(null),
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

export type PdfStatus = "pending" | "rendering" | "ready" | "failed";

export interface Signed {
  sendId: string;
  /** The frozen documents, byte for byte what was hashed. */
  html: string;
  record: SignedRecord;
  pdfStatus: PdfStatus | null;
  /** SHA-256 of the signed PDF, once made. */
  pdfSha256: string | null;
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
    pdfStatus: r.pdf_status,
    pdfSha256: r.pdf_sha256,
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
  pdf: "signed.pdf",
  documents: "signed-documents.html",
  certificate: "signature-certificate.html",
} as const;
export type SignedFile = keyof typeof SIGNED_FILES;

/**
 * The signed-copy email for each party. With a PDF: the PDF alone (documents and certificate in
 * one file) and its SHA-256 in the text. Without one: the documents and the certificate as HTML.
 * The client's comes as "<freelancer> via Applyvue", replies go to the freelancer, and it says
 * what is due and how to pay. Each has its own idempotency key, so a retry never sends twice.
 */
export function signedCopyMails(
  signed: Signed,
  /** The deal as signed, with the live payment instructions. */
  deal: Deal,
  freelancerName: string,
  pdf: Uint8Array | null,
): Mail[] {
  const { record } = signed;
  if (!record.completedAt) return [];
  const freelancer = record.signatures.find((s) => s.party === "freelancer");
  const attachments: MailAttachment[] =
    pdf && signed.pdfSha256
      ? [
          {
            filename: `v${String(record.version)}-${SIGNED_FILES.pdf}`,
            content: pdf,
            contentType: "application/pdf",
          },
        ]
      : [
          { filename: SIGNED_FILES.documents, content: signed.html, contentType: "text/html" },
          {
            filename: SIGNED_FILES.certificate,
            content: certificateHtml(record),
            contentType: "text/html",
          },
        ];
  return record.signatures.map((s) => {
    const text = [
      `Hi ${s.name},`,
      "",
      `"${record.title}" (version ${String(record.version)}) is now signed by both parties.`,
      ...(pdf && signed.pdfSha256
        ? [
            "Your signed copy is attached as a PDF: the signed documents, then a signature certificate with the record of who signed and when.",
            `SHA-256 of the PDF: ${signed.pdfSha256}`,
          ]
        : [
            "Your signed copy is attached: the signed documents and a signature certificate with the SHA-256 that shows the documents were not changed.",
          ]),
      "",
      "Keep this email and the attachment.",
      ...(s.party === "client" ? payLines(deal, freelancerName) : []),
    ].join("\n");
    return {
      fromName: s.party === "client" ? freelancerName : "",
      to: s.email,
      replyTo: s.party === "client" ? freelancer?.email : undefined,
      subject: `Signed: ${record.title}`,
      text,
      html: text
        .split("\n")
        .map((l) => (l ? `<p>${escapeHtml(l)}</p>` : ""))
        .join(""),
      idempotencyKey: `signed:${signed.sendId}:${s.party}`,
      attachments,
    };
  });
}
