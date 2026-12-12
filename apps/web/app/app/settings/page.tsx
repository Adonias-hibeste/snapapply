import type { Metadata } from "next";
import { Card } from "@applyvue/ui/Card";
import { requireWorkspace } from "@/lib/library/workspace";
import { loadUsage } from "@/lib/plans";
import { env } from "@/lib/env";
import { PlanCard } from "@/components/plans/PlanCard";
import Link from "next/link";
import { ProfileForm } from "./ProfileForm";
import { BrandForm } from "./BrandForm";
import { NotificationsForm } from "./NotificationsForm";
import { DataExport, type ExportInfo } from "./DataExport";
import { DeleteAccount } from "./DeleteAccount";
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

const SECTIONS = [
  ["profile", "Profile"],
  ["account", "Account"],
  ["plan", "Plan and billing"],
  ["writing", "Writing"],
  ["notifications", "Notifications"],
  ["brand", "Brand"],
  ["telegram", "Telegram"],
  ["security", "Security"],
  ["data", "Data and privacy"],
] as const;

/** One part of the page, reachable from the section menu. */
function Section({
  id,
  title,
  hint,
  children,
}: {
  id: (typeof SECTIONS)[number][0];
  title: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="flex scroll-mt-6 flex-col gap-3">
      <div>
        <h2 id={`${id}-title`} className="text-heading font-semibold">
          {title}
        </h2>
        {hint && <p className="text-small text-muted">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

export default async function SettingsPage() {
  const { supabase, user, workspaceId } = await requireWorkspace();
  const [
    { data: sessions },
    { data: factors },
    { count: linked },
    { data: settings },
    usage,
    { data: profile },
    { data: brand },
    { data: lastExport },
  ] = await Promise.all([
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
    supabase
      .from("profiles")
      .select("display_name, headline, hourly_rate_minor, currency, timezone")
      .eq("user_id", user.id)
      .eq("workspace_id", workspaceId)
      .maybeSingle(),
    supabase.from("brand_kits").select("accent, font_pair").maybeSingle(),
    supabase
      .from("data_exports")
      .select("id, status, size_bytes, expires_at, error")
      .eq("workspace_id", workspaceId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);
  // The runtime's list may leave out the profile's zone (UTC is often missing); keep it first.
  const timezone = profile?.timezone ?? "UTC";
  const zones = [timezone, ...Intl.supportedValuesOf("timeZone").filter((z) => z !== timezone)];
  // `totp` lists verified factors only.
  const totp = factors?.totp[0];
  const signIn = [
    ...new Set(
      (user.identities ?? []).map((i) => (i.provider === "google" ? "Google" : "Email link")),
    ),
  ];

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-title font-semibold lg:text-display">Settings</h1>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[180px_minmax(0,48rem)]">
        <nav aria-label="Settings sections" className="min-w-0 lg:sticky lg:top-6 lg:self-start">
          <ul className="-mx-1 flex gap-1 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible">
            {SECTIONS.map(([id, label]) => (
              <li key={id}>
                <a
                  href={`#${id}`}
                  className="block whitespace-nowrap rounded-input px-2.5 py-1.5 text-small text-muted hover:bg-surface-2 hover:text-text"
                >
                  {label}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="flex min-w-0 flex-col gap-10">
          <Section
            id="profile"
            title="Profile"
            hint="How you appear on proof pages, deals and emails to clients."
          >
            <Card>
              <ProfileForm
                name={profile?.display_name ?? ""}
                headline={profile?.headline ?? ""}
                rate={
                  profile?.hourly_rate_minor == null ? "" : String(profile.hourly_rate_minor / 100)
                }
                currency={profile?.currency ?? "USD"}
                timezone={timezone}
                zones={zones}
              />
            </Card>
          </Section>

          <Section id="account" title="Account">
            <Card>
              <dl className="grid gap-2 text-small sm:grid-cols-[140px_1fr]">
                <dt className="text-muted">Email</dt>
                <dd>{user.email}</dd>
                <dt className="text-muted">Sign in with</dt>
                <dd>{signIn.join(", ") || "Email link"}</dd>
              </dl>
            </Card>
          </Section>

          {usage && (
            <Section id="plan" title="Plan and billing">
              <PlanCard usage={usage} billingReady={env.billingReady()} />
              <p className="text-small text-muted">
                Full refund within 14 days of your first payment.{" "}
                <a
                  href="/refunds"
                  className="text-accent underline underline-offset-2 hover:decoration-2"
                >
                  Refund policy
                </a>{" "}
                and{" "}
                <a
                  href="/terms"
                  className="text-accent underline underline-offset-2 hover:decoration-2"
                >
                  terms
                </a>
                .
              </p>
            </Section>
          )}

          {settings && (
            <Section id="writing" title="Writing" hint="Defaults for drafts and follow-ups.">
              <Card>
                <WorkspaceForm
                  followupDays={settings.followup_days}
                  noteLimit={settings.connection_note_limit}
                  tone={settings.default_tone}
                />
                <p className="mt-4 text-small text-muted">
                  How drafts sound is learned in{" "}
                  <Link
                    href="/app/voice"
                    className="text-accent underline underline-offset-2 hover:decoration-2"
                  >
                    Voice
                  </Link>
                  ; the facts and projects they may use are in the{" "}
                  <Link
                    href="/app/library"
                    className="text-accent underline underline-offset-2 hover:decoration-2"
                  >
                    Library
                  </Link>
                  .
                </p>
              </Card>
            </Section>
          )}

          {settings && (
            <Section id="notifications" title="Notifications">
              <Card>
                <NotificationsForm reminderEmail={settings.reminder_email} />
              </Card>
            </Section>
          )}

          <Section
            id="brand"
            title="Brand"
            hint="The colour, font and logo on your proof pages and deal documents."
          >
            <Card>
              <BrandForm accent={brand?.accent ?? "#F5A524"} font={brand?.font_pair ?? "inter"} />
            </Card>
          </Section>

          <Section id="telegram" title="Telegram">
            <Card>
              <TelegramConnect linked={(linked ?? 0) > 0} />
            </Card>
          </Section>

          <Section id="security" title="Security">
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
                  <li
                    key={s.id}
                    className="flex flex-wrap items-center gap-3 py-3 first:pt-0 last:pb-0"
                  >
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
          </Section>

          <Section id="data" title="Data and privacy">
            <p className="text-small text-muted">
              What we collect, who processes it and how long we keep it:{" "}
              <a
                href="/privacy"
                className="text-accent underline underline-offset-2 hover:decoration-2"
              >
                privacy policy
              </a>
              .
            </p>
            <Card title="Export your data">
              <DataExport
                latest={
                  lastExport
                    ? {
                        id: lastExport.id,
                        status: lastExport.status as ExportInfo["status"],
                        sizeBytes: lastExport.size_bytes,
                        expiresAt: lastExport.expires_at,
                        error: lastExport.error,
                      }
                    : null
                }
              />
            </Card>
            <Card title="Delete your account">
              <DeleteAccount
                email={user.email ?? ""}
                hasTotp={Boolean(totp)}
                paid={Boolean(usage?.billing && usage.billing.status !== "canceled")}
              />
            </Card>
          </Section>
        </div>
      </div>
    </div>
  );
}
