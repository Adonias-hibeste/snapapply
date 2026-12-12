"use server";

import { requireUser } from "../auth/session";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface Notice {
  id: string;
  kind: string;
  title: string;
  href: string;
  createdAt: string;
  read: boolean;
}

/** Where a notification leads: the deal pack for deal events, the application, else the job. */
function href(n: { kind: string; application_id: string | null; job_id: string | null }): string {
  if (n.kind === "export_ready") return "/app/settings#data";
  if (n.application_id && n.kind.startsWith("deal_")) {
    return `/app/applications/${n.application_id}/deal`;
  }
  if (n.application_id) return `/app/applications/${n.application_id}`;
  if (n.job_id) return `/app/jobs/${n.job_id}`;
  return "/app";
}

/** The latest 20, and how many are unread in all. */
export async function listNotifications(): Promise<{ items: Notice[]; unread: number }> {
  const { supabase } = await requireUser();
  const [{ data }, { count }] = await Promise.all([
    supabase
      .from("notifications")
      .select("id, kind, title, application_id, job_id, created_at, read_at")
      .order("created_at", { ascending: false })
      .limit(20),
    supabase.from("notifications").select("id", { count: "exact", head: true }).is("read_at", null),
  ]);
  return {
    items: (data ?? []).map((n) => ({
      id: n.id,
      kind: n.kind,
      title: n.title,
      href: href(n),
      createdAt: n.created_at,
      read: n.read_at !== null,
    })),
    unread: count ?? 0,
  };
}

/** Marks the given ones read, or all when none are given. */
export async function markNotificationsRead(ids?: string[]): Promise<void> {
  if (ids && (ids.length === 0 || ids.length > 50 || !ids.every((id) => UUID.test(id)))) return;
  const { supabase } = await requireUser();
  await supabase.rpc("mark_notifications_read", ids ? { ids } : {});
}
