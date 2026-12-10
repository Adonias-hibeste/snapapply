import type { Metadata } from "next";
import { getStats } from "@/lib/data/stats";
import { requireUser } from "@/lib/auth/session";
import { StatsView } from "./StatsView";

export const metadata: Metadata = { title: "Stats" };

export default async function StatsPage() {
  const { supabase } = await requireUser();
  const stats = await getStats(supabase);
  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-title font-semibold lg:text-display">Stats</h1>
      <StatsView stats={stats} />
    </div>
  );
}
