import { loadSignedRecordByToken } from "@/lib/deal/client";
import { SIGNED_FILES, parseSigned, signedFileResponse, type SignedFile } from "@/lib/deal/signed";

const isFile = (f: string): f is SignedFile => Object.hasOwn(SIGNED_FILES, f);

/** The client's signed copy: the frozen documents or the signature certificate. */
export async function GET(
  _: Request,
  { params }: { params: Promise<{ token: string; file: string }> },
) {
  const { token, file } = await params;
  const signed = isFile(file) ? parseSigned(await loadSignedRecordByToken(token)) : null;
  if (!signed || !isFile(file)) return new Response("Not found", { status: 404 });
  return signedFileResponse(signed, file);
}
