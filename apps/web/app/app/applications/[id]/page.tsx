import type { Metadata } from "next";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getApplication } from "@/lib/data/applications";
import { getProofSetup } from "@/lib/data/proof";
import { requireUser } from "@/lib/auth/session";
import { Detail } from "./Detail";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const metadata: Metadata = { title: "Application" };

export default async function ApplicationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const { supabase } = await requireUser();
  // Another workspace's application looks exactly like a missing one.
  const [app, proof, { data: settings }] = await Promise.all([
    getApplication(supabase, id),
    getProofSetup(supabase, id),
    supabase.from("workspace_settings").select("connection_note_limit").maybeSingle(),
  ]);
  if (!app) notFound();
  return (
    <div className="flex flex-col gap-5">
      <Link
        href="/app"
        className="inline-flex w-fit items-center gap-1.5 text-small text-muted hover:text-text"
      >
        <ArrowLeft size={16} strokeWidth={1.75} aria-hidden />
        Tracker
      </Link>
      <Detail app={app} proof={proof} noteLimit={settings?.connection_note_limit ?? 200} />
    </div>
  );
}
