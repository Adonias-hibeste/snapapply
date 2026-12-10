import type { Metadata } from "next";
import { listApplications } from "@/lib/data/applications";
import { requireUser } from "@/lib/auth/session";
import { Tracker } from "./Tracker";

export const metadata: Metadata = { title: "Tracker" };

export default async function TrackerPage() {
  const { supabase, user } = await requireUser();
  const [apps, { count }] = await Promise.all([
    listApplications(supabase),
    supabase
      .from("telegram_links")
      .select("chat_id", { count: "exact", head: true })
      .eq("user_id", user.id),
  ]);
  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-title font-semibold lg:text-display">Tracker</h1>
      <Tracker apps={apps} telegramLinked={(count ?? 0) > 0} />
    </div>
  );
}
