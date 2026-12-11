import { loadSignedPdfByToken, loadSignedRecordByToken } from "@/lib/deal/client";
import { bytesFromHex, isSignedFile, parseSigned, signedFileResponse } from "@/lib/deal/signed";

/** The client's signed copy: the PDF, the frozen documents or the signature certificate. */
export async function GET(
  _: Request,
  { params }: { params: Promise<{ token: string; file: string }> },
) {
  const { token, file } = await params;
  if (!isSignedFile(file)) return new Response("Not found", { status: 404 });
  const signed = parseSigned(await loadSignedRecordByToken(token));
  if (!signed) return new Response("Not found", { status: 404 });
  const pdf = file === "pdf" ? bytesFromHex(await loadSignedPdfByToken(token)) : null;
  return signedFileResponse(signed, file, pdf);
}
