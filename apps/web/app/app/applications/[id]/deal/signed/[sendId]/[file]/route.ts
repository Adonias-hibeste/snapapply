import { parseSigned, SIGNED_FILES, signedFileResponse, type SignedFile } from "@/lib/deal/signed";
import { requireUser } from "@/lib/auth/session";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isFile = (f: string): f is SignedFile => Object.hasOwn(SIGNED_FILES, f);

/** The freelancer's signed copy, kept even after the client's link is turned off. */
export async function GET(
  _: Request,
  { params }: { params: Promise<{ sendId: string; file: string }> },
) {
  const { sendId, file } = await params;
  if (!UUID.test(sendId) || !isFile(file)) return new Response("Not found", { status: 404 });
  const { supabase } = await requireUser();
  const { data } = await supabase.rpc("my_signed_record", { p_send_id: sendId });
  const signed = parseSigned(data);
  if (!signed) return new Response("Not found", { status: 404 });
  return signedFileResponse(signed, file);
}
