import Link from "next/link";
import { ArrowRight, Send } from "lucide-react";
import { Card } from "@applyvue/ui/Card";
import { requireUser } from "@/lib/auth/session";

export default async function AppHome() {
  const { supabase, user } = await requireUser();
  const [{ data: profile }, { count: linked }] = await Promise.all([
    supabase.from("profiles").select("display_name").eq("user_id", user.id).maybeSingle(),
    supabase
      .from("telegram_links")
      .select("chat_id", { count: "exact", head: true })
      .eq("user_id", user.id),
  ]);
  const name = profile?.display_name || user.email?.split("@")[0] || "there";
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-display font-semibold tracking-[-0.02em]">Hi {name}</h1>
        <p className="mt-1 text-body text-muted">Your workspace is ready.</p>
      </div>
      <Card title="Telegram">
        <div className="flex flex-wrap items-center gap-4">
          <span className="grid size-10 shrink-0 place-items-center rounded-card bg-surface-2 text-info">
            <Send size={18} strokeWidth={1.75} aria-hidden />
          </span>
          <p className="min-w-0 flex-1 text-small text-muted">
            {linked
              ? "Telegram is connected. Send the bot a job post or a screenshot from anywhere."
              : "Connect Telegram to send job posts and screenshots straight from your phone."}
          </p>
          <Link
            href="/app/settings#telegram"
            className="inline-flex h-9 items-center gap-1.5 rounded-card border border-border bg-surface px-3 text-small font-medium hover:bg-surface-2"
          >
            {linked ? "Manage" : "Connect Telegram"}
            <ArrowRight size={14} aria-hidden />
          </Link>
        </div>
      </Card>
    </div>
  );
}
