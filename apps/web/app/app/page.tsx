import type { Metadata } from "next";
import { Plus } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { listApplications } from "@/lib/data/applications";
import { requireUser } from "@/lib/auth/session";
import { Captures } from "./Captures";
import { Tracker } from "./Tracker";

export const metadata: Metadata = { title: "Tracker" };

export default async function TrackerPage() {
  const { supabase, user } = await requireUser();
  const [apps, { count }, { data: captures }, { data: profile }] = await Promise.all([
    listApplications(supabase),
    supabase
      .from("telegram_links")
      .select("chat_id", { count: "exact", head: true })
      .eq("user_id", user.id),
    // Captured jobs not yet in the tracker: being read, failed, or waiting to be checked.
    supabase
      .from("jobs")
      .select("id, title, company, capture_status, created_at, applications!left(id)")
      .not("capture_status", "is", null)
      .is("applications", null)
      .order("created_at", { ascending: false })
      .limit(10),
    supabase.from("profiles").select("onboarded_at").eq("user_id", user.id).limit(1).maybeSingle(),
  ]);
  // A new account is set up first; "Skip setup for now" marks it done too.
  if (profile && !profile.onboarded_at) redirect("/app/welcome");
  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-title font-semibold lg:text-display">Tracker</h1>
        <Link
          href="/app/jobs/new"
          className="inline-flex h-9 items-center gap-1.5 rounded-card bg-accent px-3 text-small font-medium text-accent-fg hover:brightness-110"
        >
          <Plus size={16} strokeWidth={2} aria-hidden />
          New job
        </Link>
      </div>
      <Captures
        items={(captures ?? []).map((c) => ({
          id: c.id,
          title: c.title ?? "Untitled job",
          company: c.company,
          status: c.capture_status ?? "pending",
        }))}
      />
      <Tracker apps={apps} telegramLinked={(count ?? 0) > 0} />
    </div>
  );
}
