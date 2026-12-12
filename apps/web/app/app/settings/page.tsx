import type { Metadata } from "next";
import { Card } from "@applyvue/ui/Card";
import { requireWorkspace } from "@/lib/library/workspace";
import { loadUsage } from "@/lib/plans";
import { env } from "@/lib/env";
import { PlanCard } from "@/components/plans/PlanCard";
import { revokeSession, signOutOtherSessions, removeTotp } from "@/lib/account/actions";
import { TotpSetup } from "./TotpSetup";
import { TelegramConnect } from "./TelegramConnect";
import { WorkspaceForm } from "./WorkspaceForm";

export const metadata: Metadata = { title: "Settings" };

function device(ua: string | null): string {
  if (!ua) return "Unknown device";
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /Chrome\//.test(ua)
      ? "Chrome"
      : /Firefox\//.test(ua)
        ? "Firefox"
        : /Safari\//.test(ua)
          ? "Safari"
          : "Browser";
  const os = /iPhone|iPad/.test(ua)
    ? "iOS"
    : /Android/.test(ua)
      ? "Android"
      : /Mac OS X/.test(ua)
        ? "macOS"
        : /Windows/.test(ua)
          ? "Windows"
          : /Linux/.test(ua)
            ? "Linux"
            : "";
  return os ? `${browser} on ${os}` : browser;
}

const when = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" });

export default async function SettingsPage() {
  const { supabase, user, workspaceId } = await requireWorkspace();
  const [{ data: sessions }, { data: factors }, { count: linked }, { data: settings }, usage] =
    await Promise.all([
      supabase.rpc("list_my_sessions"),
      supabase.auth.mfa.listFactors(),
      supabase
        .from("telegram_links")
        .select("chat_id", { count: "exact", head: true })
        .eq("user_id", user.id),
      supabase
        .from("workspace_settings")
        .select("followup_days, connection_note_limit, default_tone, reminder_email")
        .limit(1)
        .maybeSingle(),
      loadUsage(supabase, workspaceId),
    ]);
  // `totp` lists verified factors only.
  const totp = factors?.totp[0];

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <h1 className="text-title font-semibold lg:text-display">Settings</h1>

      <Card title="Account">
        <p className="text-small text-muted">
          Signed in as <span className="text-text">{user.email}</span>
        </p>
      </Card>

      {usage && (
        <section id="plan" className="scroll-mt-6">
          <PlanCard usage={usage} billingReady={env.billingReady()} />
        </section>
      )}

      {settings && (
        <Card title="Drafts and follow-ups">
          <WorkspaceForm
            followupDays={settings.followup_days}
            noteLimit={settings.connection_note_limit}
            tone={settings.default_tone}
            reminderEmail={settings.reminder_email}
          />
        </Card>
      )}

      <section id="telegram">
        <Card title="Telegram">
          <TelegramConnect linked={(linked ?? 0) > 0} />
        </Card>
      </section>

      <Card title="Two-factor authentication">
        {totp ? (
          <div className="flex flex-wrap items-center gap-3">
            <p className="flex-1 text-small text-muted">
              On. Each new sign-in asks for a code from your authenticator app.
            </p>
            <form action={removeTotp}>
              <input type="hidden" name="factorId" value={totp.id} />
              <button
                type="submit"
                className="h-9 rounded-card border border-border px-3 text-small text-danger hover:bg-surface-2"
              >
                Turn off
              </button>
            </form>
          </div>
        ) : (
          <TotpSetup />
        )}
      </Card>

      <Card title="Where you're signed in">
        <ul className="divide-y divide-border">
          {(sessions ?? []).map((s) => (
            <li key={s.id} className="flex flex-wrap items-center gap-3 py-3 first:pt-0 last:pb-0">
              <div className="min-w-0 flex-1">
                <p className="text-small font-medium">
                  {device(s.user_agent)}
                  {s.is_current && (
                    <span className="ml-2 text-caption text-success">This device</span>
                  )}
                </p>
                <p className="text-caption text-muted">
                  {s.ip} · last active{" "}
                  {s.refreshed_at ? when.format(new Date(s.refreshed_at)) : "unknown"}
                </p>
              </div>
              {!s.is_current && (
                <form action={revokeSession}>
                  <input type="hidden" name="id" value={s.id} />
                  <button
                    type="submit"
                    className="h-8 rounded-input px-2.5 text-small text-muted hover:bg-surface-2 hover:text-text"
                  >
                    Sign out
                  </button>
                </form>
              )}
            </li>
          ))}
        </ul>
        {(sessions ?? []).length > 1 && (
          <form action={signOutOtherSessions} className="mt-4">
            <button
              type="submit"
              className="h-9 rounded-card border border-border px-3 text-small hover:bg-surface-2"
            >
              Sign out everywhere else
            </button>
          </form>
        )}
      </Card>
    </div>
  );
}
