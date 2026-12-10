import type { Metadata } from "next";
import { listWaiting } from "@/lib/data/followups";
import { requireUser } from "@/lib/auth/session";
import { FollowUps } from "./FollowUps";

export const metadata: Metadata = { title: "Follow-ups" };

export default async function FollowUpsPage() {
  const { supabase } = await requireUser();
  const items = await listWaiting(supabase);
  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-title font-semibold lg:text-display">Follow-ups</h1>
      <FollowUps items={items} />
    </div>
  );
}
