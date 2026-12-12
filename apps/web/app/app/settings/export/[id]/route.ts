// Downloads a finished data export (M6 step 4): a signed link for one minute, made with the
// user's own session, so storage policies check the workspace again.
import { NextResponse } from "next/server";
import { requireWorkspace } from "@/lib/library/workspace";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await params;
  if (!UUID.test(id)) return new NextResponse(null, { status: 404 });
  const { supabase } = await requireWorkspace();
  const { data: row } = await supabase
    .from("data_exports")
    .select("storage_path, status, expires_at, finished_at")
    .eq("id", id)
    .maybeSingle();
  if (
    !row?.storage_path ||
    row.status !== "ready" ||
    (row.expires_at && new Date(row.expires_at) < new Date())
  ) {
    return new NextResponse("This export is no longer available.", { status: 410 });
  }
  const day = (row.finished_at ?? new Date().toISOString()).slice(0, 10);
  const { data } = await supabase.storage
    .from("exports")
    .createSignedUrl(row.storage_path, 60, { download: `applyvue-export-${day}.zip` });
  if (!data) return new NextResponse("Couldn't open the export. Try again.", { status: 500 });
  return NextResponse.redirect(data.signedUrl);
}
