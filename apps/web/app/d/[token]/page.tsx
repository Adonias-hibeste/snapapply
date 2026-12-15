import { DemoLinkNote } from "@/components/demo/DemoBanner";
import { linkIsDemo } from "@/lib/demo/links";
import type { Metadata } from "next";
import { cache } from "react";
import { notFound } from "next/navigation";
import { LogoMark } from "@applyvue/ui/Logo";
import { dealToJson } from "@applyvue/core/deal/starter";
import { loadDealView } from "@/lib/deal/client";
import { supabaseServer } from "@/lib/supabase/server";
import { ViewTracker } from "../../p/[token]/ViewTracker";
import { DealClient } from "./DealClient";

// Every visit reads the link fresh, so a link turned off or a new version shows at once.
export const dynamic = "force-dynamic";

const view = cache(loadDealView);

export async function generateMetadata({
  params,
}: {
  params: Promise<{ token: string }>;
}): Promise<Metadata> {
  const v = await view((await params).token);
  return {
    title: { absolute: v ? `Proposal from ${v.name}` : "Link not available" },
    description: null,
    robots: { index: false, follow: false, nocache: true },
    referrer: "no-referrer",
  };
}

export default async function DealPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const v = await view(token);
  // Unknown, turned off and expired links all look the same.
  if (!v) notFound();

  // The freelancer opening their own link sees it as the client does, but can't act for them.
  const supabase = await supabaseServer();
  const { data: user } = await supabase.auth.getUser();
  const own =
    user.user !== null &&
    (await supabase.from("share_links").select("id").eq("id", v.linkId).maybeSingle()).data !==
      null;

  const demo = await linkIsDemo(token);
  return (
    <>
      {demo && <DemoLinkNote />}
      <main className="mx-auto flex min-h-dvh max-w-5xl flex-col gap-8 px-5 py-10 sm:py-14">
        {own ? (
          <p className="rounded-card border border-border bg-surface-2/60 px-3 py-2 text-small text-muted">
            This is your proposal as the client sees it. Your visits are not counted, and you can't
            comment or accept here.
          </p>
        ) : (
          <ViewTracker token={token} base="/d" />
        )}

        <header className="flex flex-col gap-2">
          <span className="h-1 w-12 rounded-full bg-accent" aria-hidden />
          <h1 className="text-display font-semibold text-balance">
            {v.jobTitle ?? "Proposal"}
            {/* Many job titles already name the company. */}
            {v.company && !(v.jobTitle ?? "").toLowerCase().includes(v.company.toLowerCase())
              ? ` for ${v.company}`
              : ""}
          </h1>
          <p className="text-small text-muted">
            From {v.name} · version {String(v.n)}
          </p>
        </header>

        <DealClient
          token={token}
          own={own}
          sendId={v.sendId}
          theme={v.theme}
          data={dealToJson(v.deal)}
          documents={v.documents}
          addons={v.addons}
          accepted={v.accepted}
          freelancer={v.name}
          comments={v.comments}
          hasContract={v.hasContract}
          frozen={v.frozen}
          sha256={v.sha256}
          completedAt={v.completedAt}
          depositReceivedAt={v.depositReceivedAt}
          paymentInstructions={v.paymentInstructions}
          pdfReady={v.pdfReady}
          signatures={v.signatures}
        />

        <footer className="mt-auto flex items-center gap-2 pt-6 text-caption text-muted">
          <LogoMark size={16} />
          Shared with Applyvue
          <span aria-hidden>·</span>
          <a href="/privacy" className="hover:text-text hover:underline">
            Privacy
          </a>
        </footer>
      </main>
    </>
  );
}
