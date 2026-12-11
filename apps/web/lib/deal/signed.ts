import "server-only";
// Signed deals (M5 steps 9 and 11): the HTML both parties sign and the signed-copy downloads.
// The record's parsing and the signed-copy emails live in core, shared with the worker, which
// makes the PDF and sends the emails once both have signed.
import { dealSchema } from "@applyvue/core/deal/deal";
import { dealDocSchema } from "@applyvue/core/deal/document";
import { DEAL_DOC_KINDS } from "@applyvue/core/deal/ops";
import { THEMES, type Theme } from "@applyvue/core/deal/render";
import { certificateHtml, signedPacket } from "@applyvue/core/deal/sign";
import { SIGNED_FILES, titleFor, type Signed, type SignedFile } from "@applyvue/core/deal/signed";

export { parseSigned, SIGNED_FILES, titleFor } from "@applyvue/core/deal/signed";
export type { Signed, SignedFile } from "@applyvue/core/deal/signed";

export const isSignedFile = (f: string): f is SignedFile => Object.hasOwn(SIGNED_FILES, f);

const headers = (type: string, name: string) => ({
  "content-type": type,
  "content-disposition": `attachment; filename="${name}"`,
  "cache-control": "private, no-store",
  "x-content-type-options": "nosniff",
});

/** bytea from PostgREST comes as "\x" and hex. */
export function bytesFromHex(value: unknown): Uint8Array | null {
  if (typeof value !== "string" || !/^\\x(?:[0-9a-f]{2})+$/i.test(value)) return null;
  return Uint8Array.from(Buffer.from(value.slice(2), "hex"));
}

/**
 * A download of one of the files. The PDF needs its bytes (null until the worker made it); the
 * HTML files come from the record.
 */
export function signedFileResponse(
  signed: Signed,
  file: SignedFile,
  pdf: Uint8Array | null = null,
): Response {
  const name = `v${String(signed.record.version)}-${SIGNED_FILES[file]}`;
  if (file === "pdf") {
    if (!pdf) return new Response("Not found", { status: 404 });
    return new Response(Buffer.from(pdf), { headers: headers("application/pdf", name) });
  }
  const body = file === "documents" ? signed.html : certificateHtml(signed.record);
  return new Response(body, { headers: headers("text/html; charset=utf-8", name) });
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
