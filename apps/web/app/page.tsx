// The public home page (M7 step 4, D87): what Applyvue does, how it works, and pricing with
// the limits the database enforces. Signed-in people use "Open Applyvue".
import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { Check } from "lucide-react";
import { LogoMark } from "@applyvue/ui/Logo";
import { METRIC_LABELS, PRO_PRICE, USAGE_METRICS, type UsageMetric } from "@applyvue/core/plans";
import { LegalFooter } from "@/components/legal/LegalPage";
import { env } from "@/lib/env";
import { planCatalog } from "@/lib/plans/catalog";

export const metadata: Metadata = {
  title: { absolute: "Applyvue: proposals that sound like you, backed by your proof" },
  description:
    "Turn job posts into applications in your own voice, built only from your real work. Track replies, follow up, and send clients a deal pack to accept and sign.",
};

// Limits change rarely; read them again every hour.
export const revalidate = 3600;

const PRIMARY =
  "inline-flex h-10 items-center justify-center rounded-card bg-accent px-4 text-body font-medium text-accent-fg hover:brightness-110";
const SECONDARY =
  "inline-flex h-10 items-center justify-center rounded-card border border-border bg-surface px-4 text-body font-medium hover:bg-surface-2";

const STEPS = [
  {
    title: "Capture",
    body: "Paste a job post or drop a screenshot, on the web or in Telegram. Applyvue reads the details and scores how well it fits your work.",
  },
  {
    title: "Draft",
    body: "Get an application in the right format for Upwork, LinkedIn or email, in your voice, using only facts from your library. Missing facts are asked for, never made up.",
  },
  {
    title: "Prove",
    body: "Attach a proof page with the projects that match, and see when the client opens it.",
  },
  {
    title: "Close",
    body: "Send a deal pack with budget, timeline and contract. The client picks add-ons, comments, accepts and signs online.",
  },
];

const FEATURES = [
  "Edits in place: shorter, clearer, friendlier, with every change shown before you keep it",
  "A tracker with follow-up reminders by email or Telegram",
  "Insights on what gets replies, once you have sent enough",
  "Nothing is ever sent on your behalf on other platforms",
  "Export everything, or delete your account, at any time",
];

export default async function Home() {
  const catalog = await planCatalog();
  return (
    <div className="min-h-dvh">
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between px-5 py-5">
        <Link href="/" className="inline-flex items-center gap-2 font-semibold">
          <LogoMark size={28} /> Applyvue
        </Link>
        <nav aria-label="Main" className="flex items-center gap-2 text-small">
          <a href="#pricing" className="hidden px-2 text-muted hover:text-text sm:inline">
            Pricing
          </a>
          <Link href="/sign-in" className="px-2 text-muted hover:text-text">
            Sign in
          </Link>
          <Link href="/app" className={`${PRIMARY} h-9 px-3 text-small`}>
            Open Applyvue
          </Link>
        </nav>
      </header>

      <main>
        <section className="mx-auto w-full max-w-5xl px-5 pt-12 pb-16 sm:pt-20">
          <h1 className="max-w-3xl text-[32px] leading-[1.15] font-semibold tracking-[-0.03em] sm:text-[44px]">
            Proposals that sound like you. Backed by your proof.
          </h1>
          <p className="mt-5 max-w-2xl text-heading leading-relaxed font-normal text-muted">
            Applyvue turns job posts into applications in your own voice, built only from work you
            have really done. Then it helps you follow up and close the deal.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/sign-in" className={PRIMARY}>
              Start free
            </Link>
            {env.demoEnabled() ? (
              <Link href="/demo" className={SECONDARY}>
                Try the demo
              </Link>
            ) : (
              <a href="#how" className={SECONDARY}>
                See how it works
              </a>
            )}
          </div>
          <p className="mt-3 text-small text-muted">No card needed. Free for light use.</p>
        </section>

        <section
          id="how"
          aria-labelledby="how-title"
          className="border-y border-border bg-surface py-16"
        >
          <div className="mx-auto w-full max-w-5xl px-5">
            <h2 id="how-title" className="text-title font-semibold tracking-[-0.02em]">
              How it works
            </h2>
            <ol className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {STEPS.map((s, i) => (
                <li key={s.title} className="rounded-card border border-border bg-bg p-5">
                  <span className="num text-small font-medium text-accent">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <h3 className="mt-2 text-heading font-semibold">{s.title}</h3>
                  <p className="mt-2 text-small leading-relaxed text-muted">{s.body}</p>
                </li>
              ))}
            </ol>
            <ul className="mt-10 grid gap-3 sm:grid-cols-2">
              {FEATURES.map((f) => (
                <li key={f} className="flex gap-2 text-small">
                  <Check size={16} className="mt-0.5 shrink-0 text-success" aria-hidden />
                  {f}
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="pricing" aria-labelledby="pricing-title" className="py-16">
          <div className="mx-auto w-full max-w-5xl px-5">
            <h2 id="pricing-title" className="text-title font-semibold tracking-[-0.02em]">
              Pricing
            </h2>
            <p className="mt-2 text-small text-muted">
              Limits reset every month. Prices in US dollars; tax is added at checkout where it
              applies.
            </p>
            <div className="mt-8 grid gap-5 md:grid-cols-2">
              <Plan
                name="Free"
                price="$0"
                note="For trying it and light use"
                limits={catalog?.free ?? null}
                extras={["Budget and timeline deal packs", "Telegram bot"]}
                cta={
                  <Link href="/sign-in" className={`${SECONDARY} w-full`}>
                    Start free
                  </Link>
                }
              />
              <Plan
                name="Pro"
                price={`$${String(PRO_PRICE.monthly)}`}
                per="a month"
                note={`or $${String(PRO_PRICE.yearly)} a year (two months free)`}
                limits={catalog?.pro ?? null}
                extras={["Contracts and e-signatures", "Everything in Free"]}
                highlight
                cta={
                  <Link href="/sign-in?next=/app/settings" className={`${PRIMARY} w-full`}>
                    Start free, upgrade in Settings
                  </Link>
                }
              />
            </div>
            <p className="mt-4 text-small text-muted">
              Full refund within 14 days of your first payment.{" "}
              <Link href="/refunds" className="underline underline-offset-2 hover:text-text">
                Refund policy
              </Link>
            </p>
          </div>
        </section>
      </main>

      <footer className="mx-auto w-full max-w-5xl px-5 pb-10">
        <LegalFooter />
      </footer>
    </div>
  );
}

function Plan(props: {
  name: string;
  price: string;
  per?: string;
  note: string;
  limits: Record<UsageMetric, number | null> | null;
  extras: string[];
  highlight?: boolean;
  cta: ReactNode;
}) {
  const { limits } = props;
  return (
    <section
      aria-label={`${props.name} plan`}
      className={`flex flex-col rounded-card border bg-surface p-6 ${props.highlight ? "border-accent" : "border-border"}`}
    >
      <h3 className="text-heading font-semibold">{props.name}</h3>
      <p className="mt-3">
        <span className="text-display font-semibold tracking-[-0.02em]">{props.price}</span>
        {props.per && <span className="text-small text-muted"> {props.per}</span>}
      </p>
      <p className="text-small text-muted">{props.note}</p>
      <ul className="mt-5 flex-1 space-y-2 text-small">
        {limits &&
          USAGE_METRICS.map((m) => {
            const n = limits[m];
            return (
              <li key={m} className="flex justify-between gap-3 border-b border-border pb-2">
                <span>{METRIC_LABELS[m]}</span>
                <span className="num font-medium">
                  {n === null ? "Unlimited" : `${n.toLocaleString("en-US")} a month`}
                </span>
              </li>
            );
          })}
        {props.extras.map((e) => (
          <li key={e} className="flex gap-2">
            <Check size={16} className="mt-0.5 shrink-0 text-success" aria-hidden />
            {e}
          </li>
        ))}
      </ul>
      <div className="mt-6">{props.cta}</div>
    </section>
  );
}
