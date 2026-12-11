import { check } from "@applyvue/core/deal/checker";
import { dealSchema } from "@applyvue/core/deal/deal";
import { documentDocx } from "@applyvue/core/deal/docx";
import { requireUser } from "@/lib/auth/session";
import { getDealPage } from "@/lib/deal/data";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NAMES = { budget: "budget", timeline: "timeline", contract: "contract" } as const;

/** A deal document as Word, as last saved, with today's values (M5 step 11). */
export async function GET(
  _: Request,
  { params }: { params: Promise<{ id: string; kind: string }> },
) {
  const { id, kind } = await params;
  if (!UUID.test(id) || !Object.hasOwn(NAMES, kind)) {
    return new Response("Not found", { status: 404 });
  }
  const { supabase, user } = await requireUser();
  const page = await getDealPage(supabase, id, user.id);
  const doc = page?.documents.find((d) => d.kind === kind);
  const deal = dealSchema.safeParse(page?.pack?.data);
  if (!page?.pack || !doc || !deal.success) return new Response("Not found", { status: 404 });
  const title = page.company ? `${page.title}, ${page.company}` : page.title;
  const bytes = await documentDocx(
    doc.content,
    { deal: deal.data, result: check(deal.data) },
    page.pack.theme,
    title,
  );
  const slug = (page.company ?? page.title)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 40);
  return new Response(Buffer.from(bytes), {
    headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "content-disposition": `attachment; filename="${slug || "deal"}-${doc.kind}.docx"`,
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
    },
  });
}
