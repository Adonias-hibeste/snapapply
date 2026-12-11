import type { Metadata } from "next";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Card } from "@applyvue/ui/Card";
import { DealPack } from "@/components/deal/DealPack";
import { StartDealPack } from "@/components/deal/StartDealPack";
import { requireUser } from "@/lib/auth/session";
import { getDealPage } from "@/lib/deal/data";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const metadata: Metadata = { title: "Deal pack" };

export default async function DealPackPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const { supabase, user } = await requireUser();
  const page = await getDealPage(supabase, id, user.id);
  if (!page) notFound();
  const pack = page.pack;
  return (
    <div className="flex flex-col gap-5">
      <Link
        href={`/app/applications/${id}`}
        className="inline-flex w-fit items-center gap-1.5 text-small text-muted hover:text-text"
      >
        <ArrowLeft size={16} strokeWidth={1.75} aria-hidden />
        Application
      </Link>
      <header>
        <h1 className="text-title font-semibold">Deal pack</h1>
        <p className="text-small text-muted">
          {page.title}
          {page.company ? ` · ${page.company}` : ""}
        </p>
      </header>
      {pack ? (
        <DealPack page={{ ...page, pack }} />
      ) : (
        <Card>
          <div className="flex flex-col items-start gap-3">
            <p className="max-w-prose text-body">
              A deal pack is the budget, timeline and contract you send once a client is interested.
              It starts from this job: the client, the budget in the post, a 30% deposit and two
              milestones. You change all of it.
            </p>
            <StartDealPack applicationId={id} />
          </div>
        </Card>
      )}
    </div>
  );
}
