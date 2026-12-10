import type { Metadata } from "next";
import { getInsights } from "@/lib/data/insights";
import { getLatency } from "@/lib/data/latency";
import { getStats } from "@/lib/data/stats";
import { requireUser } from "@/lib/auth/session";
import { AiSpeed } from "./AiSpeed";
import { Insights } from "./Insights";
import { StatsView } from "./StatsView";

export const metadata: Metadata = { title: "Stats" };

export default async function StatsPage() {
  const { supabase } = await requireUser();
  const [stats, latency, insights] = await Promise.all([
    getStats(supabase),
    getLatency(supabase),
    getInsights(supabase),
  ]);
  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-title font-semibold lg:text-display">Stats</h1>
      <StatsView stats={stats} />
      <Insights data={insights} />
      <AiSpeed rows={latency} />
    </div>
  );
}
