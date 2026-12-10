import type { Metadata } from "next";
import { getLatency } from "@/lib/data/latency";
import { getStats } from "@/lib/data/stats";
import { requireUser } from "@/lib/auth/session";
import { AiSpeed } from "./AiSpeed";
import { StatsView } from "./StatsView";

export const metadata: Metadata = { title: "Stats" };

export default async function StatsPage() {
  const { supabase } = await requireUser();
  const [stats, latency] = await Promise.all([getStats(supabase), getLatency(supabase)]);
  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-title font-semibold lg:text-display">Stats</h1>
      <StatsView stats={stats} />
      <AiSpeed rows={latency} />
    </div>
  );
}
