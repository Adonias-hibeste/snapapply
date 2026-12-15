import { DemoLinkNote } from "@/components/demo/DemoBanner";
import { linkIsDemo } from "@/lib/demo/links";
import type { Metadata } from "next";
import type { CSSProperties } from "react";
import { cache } from "react";
import { notFound } from "next/navigation";
import { ExternalLink, Quote } from "lucide-react";
import { LogoMark } from "@applyvue/ui/Logo";
import { loadProofPage } from "@/lib/share/proof";
import { supabaseServer } from "@/lib/supabase/server";
import { ViewTracker } from "./ViewTracker";

// Every visit reads the link fresh, so a link turned off stops working at once.
export const dynamic = "force-dynamic";

const page = cache(loadProofPage);

export async function generateMetadata({
  params,
}: {
  params: Promise<{ token: string }>;
}): Promise<Metadata> {
  const proof = await page((await params).token);
  return {
    // Not "%s · Applyvue": the page is the freelancer's, not ours.
    title: { absolute: proof ? `${proof.name}: selected work` : "Link not available" },
    description: null,
    robots: { index: false, follow: false, nocache: true },
    referrer: "no-referrer",
  };
}

/** Black or white text on the brand colour, whichever reads better. */
function onAccent(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const lum = 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
  return lum > 0.55 ? "#1a1205" : "#ffffff";
}

export default async function ProofPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const proof = await page(token);
  // Unknown, turned off and expired links all look the same.
  if (!proof) notFound();

  // The owner opening their own link is not a client view.
  const supabase = await supabaseServer();
  const { data: user } = await supabase.auth.getUser();
  const own =
    user.user !== null &&
    (await supabase.from("share_links").select("id").eq("id", proof.linkId).maybeSingle()).data !==
      null;

  const brand =
    proof.accent.toLowerCase() === "#f5a524"
      ? undefined
      : ({ "--accent": proof.accent, "--accent-fg": onAccent(proof.accent) } as CSSProperties);

  const demo = await linkIsDemo(token);
  return (
    <>
      {demo && <DemoLinkNote />}
      <main
        className="mx-auto flex min-h-dvh max-w-3xl flex-col gap-10 px-5 py-10 sm:py-16"
        style={brand}
      >
        {own ? (
          <p className="rounded-card border border-border bg-surface-2/60 px-3 py-2 text-small text-muted">
            This is your proof page as clients see it. Your own visits are not counted.
          </p>
        ) : (
          <ViewTracker token={token} />
        )}

        <header className="flex flex-col gap-3">
          <span className="h-1 w-12 rounded-full bg-accent" aria-hidden />
          <h1 className="text-display font-semibold text-balance">{proof.name}</h1>
          {proof.headline && <p className="text-body-lg text-muted">{proof.headline}</p>}
          {proof.jobTitle && (
            <p className="text-small text-muted">
              Selected work for {proof.jobTitle}
              {proof.company ? ` at ${proof.company}` : ""}
            </p>
          )}
          {proof.skills.length > 0 && (
            <ul className="mt-1 flex flex-wrap gap-1.5" aria-label="Skills">
              {proof.skills.map((s) => (
                <li
                  key={s}
                  className="rounded-full border border-border px-2.5 py-0.5 text-caption"
                >
                  {s}
                </li>
              ))}
            </ul>
          )}
        </header>

        {proof.projects.length === 0 ? (
          <p className="text-body text-muted">No projects to show here yet.</p>
        ) : (
          <ol className="flex flex-col gap-8">
            {proof.projects.map((p) => (
              <li key={p.id} className="rounded-card border border-border bg-surface p-5 sm:p-6">
                <article className="flex flex-col gap-4">
                  <div>
                    <h2 className="text-title font-semibold text-balance">{p.title}</h2>
                    {p.meta.length > 0 && (
                      <p className="mt-1 text-small text-muted">{p.meta.join(" · ")}</p>
                    )}
                  </div>
                  {p.images.length > 0 && (
                    <div className="grid gap-2 sm:grid-cols-2">
                      {p.images.map((src, i) => (
                        // Signed links to private files: next/image would cache them past expiry.
                        <img
                          key={src}
                          src={src}
                          alt={`${p.title}, image ${String(i + 1)}`}
                          loading={i < 2 ? "eager" : "lazy"}
                          className="aspect-video w-full rounded-input border border-border object-cover"
                        />
                      ))}
                    </div>
                  )}
                  <Section label="What I built" text={p.built} />
                  <Section label="The problem" text={p.problem} />
                  <Section label="Result" text={p.result} />
                  {p.stack.length > 0 && (
                    <ul className="flex flex-wrap gap-1.5" aria-label="Tools">
                      {p.stack.map((s) => (
                        <li key={s} className="rounded-input bg-surface-2 px-2 py-0.5 text-caption">
                          {s}
                        </li>
                      ))}
                    </ul>
                  )}
                  {p.links.length > 0 && (
                    <ul className="flex flex-wrap gap-x-4 gap-y-1">
                      {p.links.map((l) => (
                        <li key={l.url}>
                          <a
                            href={l.url}
                            target="_blank"
                            rel="noopener noreferrer nofollow"
                            className="inline-flex items-center gap-1 text-small text-accent underline-offset-2 hover:underline"
                          >
                            {l.label || new URL(l.url).hostname}
                            <ExternalLink size={12} aria-hidden />
                          </a>
                        </li>
                      ))}
                    </ul>
                  )}
                  {p.reviews.map((r) => (
                    <figure key={r.source + r.author} className="border-l-2 border-accent pl-4">
                      <Quote size={14} className="text-muted" aria-hidden />
                      <blockquote className="mt-1 text-body whitespace-pre-line">
                        {r.body}
                      </blockquote>
                      <figcaption className="mt-2 text-small text-muted">
                        {r.author}
                        {r.title ? `, ${r.title}` : ""} ·{" "}
                        <a
                          href={r.source}
                          target="_blank"
                          rel="noopener noreferrer nofollow"
                          className="underline underline-offset-2 hover:text-text"
                        >
                          source
                        </a>
                      </figcaption>
                    </figure>
                  ))}
                </article>
              </li>
            ))}
          </ol>
        )}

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

function Section({ label, text }: { label: string; text: string }) {
  if (!text.trim()) return null;
  return (
    <div>
      <h3 className="text-caption font-medium tracking-wide text-muted uppercase">{label}</h3>
      <p className="mt-1 text-body whitespace-pre-line">{text}</p>
    </div>
  );
}
