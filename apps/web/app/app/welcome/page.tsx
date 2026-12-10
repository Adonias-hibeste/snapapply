import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { MIN_VOICE_SAMPLES } from "@applyvue/core/voice";
import { requireWorkspace } from "@/lib/library/workspace";
import { NewJob } from "../jobs/new/NewJob";
import { AboutStep, BrandStep, ProjectsStep, SkipLink, VoiceStep } from "./Steps";

export const metadata: Metadata = { title: "Welcome" };

const STEPS = [
  { id: "about", label: "You" },
  { id: "work", label: "Your work" },
  { id: "voice", label: "Your voice" },
  { id: "brand", label: "Your brand" },
  { id: "job", label: "First job" },
] as const;
type Step = (typeof STEPS)[number]["id"];

const COPY: Record<Step, { title: string; lead: string }> = {
  about: {
    title: "Welcome to Applyvue",
    lead: "Five short steps, about five minutes. Everything here can be changed later.",
  },
  work: {
    title: "What have you built?",
    lead: "One to three projects you can talk about. Jobs are scored against these, and drafts only mention what is here.",
  },
  voice: {
    title: "How do you write?",
    lead: `Paste ${String(MIN_VOICE_SAMPLES)} messages you wrote yourself (proposals, emails, cover letters). Drafts will sound like them. You can skip this.`,
  },
  brand: {
    title: "Your brand",
    lead: "A colour and a font for the pages you share with clients later.",
  },
  job: {
    title: "Your first job",
    lead: "Paste a job post, give its link or add a screenshot. You'll see what was read and how well it fits.",
  },
};

export default async function WelcomePage({
  searchParams,
}: {
  searchParams: Promise<{ step?: string }>;
}) {
  const { step: raw } = await searchParams;
  const step: Step = STEPS.some((s) => s.id === raw) ? (raw as Step) : "about";
  const { supabase, user, workspaceId } = await requireWorkspace();
  const [{ data: profile }, { data: brand }] = await Promise.all([
    supabase
      .from("profiles")
      .select("display_name, headline, skills, hourly_rate_minor, currency, timezone, onboarded_at")
      .eq("user_id", user.id)
      .eq("workspace_id", workspaceId)
      .single(),
    supabase.from("brand_kits").select("accent, font_pair").maybeSingle(),
  ]);
  // Done or skipped: the first job step is still open to them, the rest is in the app.
  if (profile?.onboarded_at && step !== "job") redirect("/app");

  const at = STEPS.findIndex((s) => s.id === step);
  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <nav aria-label="Setup steps">
        <ol className="flex gap-1.5">
          {STEPS.map((s, i) => (
            <li key={s.id} className="flex-1">
              <div
                className={`h-1 rounded-full ${i <= at ? "bg-accent" : "bg-border"}`}
                aria-hidden
              />
              <span
                className={`mt-1.5 block text-caption ${i === at ? "font-medium text-text" : "text-muted"}`}
                aria-current={i === at ? "step" : undefined}
              >
                {s.label}
              </span>
            </li>
          ))}
        </ol>
      </nav>
      <div>
        <h1 className="text-title font-semibold text-balance lg:text-display">
          {COPY[step].title}
        </h1>
        <p className="mt-1 text-body text-muted">{COPY[step].lead}</p>
      </div>
      {step === "about" && (
        <AboutStep
          name={profile?.display_name ?? ""}
          headline={profile?.headline ?? ""}
          skills={profile?.skills ?? []}
          rate={profile?.hourly_rate_minor == null ? "" : String(profile.hourly_rate_minor / 100)}
          currency={profile?.currency ?? "USD"}
        />
      )}
      {step === "work" && <ProjectsStep />}
      {step === "voice" && <VoiceStep />}
      {step === "brand" && (
        <BrandStep accent={brand?.accent ?? "#F5A524"} font={brand?.font_pair ?? "inter"} />
      )}
      {step === "job" && <NewJob />}
      {step !== "job" && <SkipLink />}
    </div>
  );
}
