import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { Shell } from "@/components/Shell";
import type { Theme } from "@/lib/app/actions";
import { requireUser } from "@/lib/auth/session";
import { DemoBanner } from "@/components/demo/DemoBanner";
import { isDemoUser } from "@/lib/demo/guard";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const { supabase, user } = await requireUser();
  const theme = (await cookies()).get("theme")?.value;
  // A light list for the command palette: titles only.
  const { data } = await supabase
    .from("applications")
    .select("id, job:jobs!inner(title, company)")
    .order("created_at", { ascending: false })
    .limit(200);
  const apps = (data ?? []).map((a) => ({
    id: a.id,
    title: a.job.title ?? a.job.company ?? "Untitled application",
    subtitle: a.job.title ? (a.job.company ?? "") : "",
  }));
  return (
    <Shell
      email={user.email ?? ""}
      theme={theme === "light" || theme === "dark" ? (theme satisfies Theme) : "system"}
      apps={apps}
    >
      {isDemoUser(user) && <DemoBanner />}
      {children}
    </Shell>
  );
}
