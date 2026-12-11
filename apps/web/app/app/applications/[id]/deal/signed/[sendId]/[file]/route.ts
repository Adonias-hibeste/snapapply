import { requireUser } from "@/lib/auth/session";
import { bytesFromHex, isSignedFile, parseSigned, signedFileResponse } from "@/lib/deal/signed";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The freelancer's signed copy, kept even after the client's link is turned off. */
export async function GET(
  _: Request,
  { params }: { params: Promise<{ sendId: string; file: string }> },
) {
  const { sendId, file } = await params;
  if (!UUID.test(sendId) || !isSignedFile(file)) return new Response("Not found", { status: 404 });
  const { supabase } = await requireUser();
  const { data } = await supabase.rpc("my_signed_record", { p_send_id: sendId });
  const signed = parseSigned(data);
  if (!signed) return new Response("Not found", { status: 404 });
  const pdf =
    file === "pdf"
      ? bytesFromHex((await supabase.rpc("my_signed_pdf", { p_send_id: sendId })).data)
      : null;
  return signedFileResponse(signed, file, pdf);
}
