// The public demo's front door (M7 step 5, D88). A button, not a plain link, so nothing signs a
// browser in just by being visited.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { LogoMark } from "@applyvue/ui/Logo";
import { env } from "@/lib/env";
import { startDemo } from "@/lib/demo/start";

export const metadata: Metadata = {
  title: "Demo",
  description: "Try Applyvue with a made-up freelancer's applications, proposals and deals.",
};

export default async function DemoPage({
  searchParams,
}: {
  searchParams: Promise<{ busy?: string; failed?: string }>;
}) {
  if (!env.demoEnabled()) notFound();
  const { busy, failed } = await searchParams;
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col justify-center px-5 py-10">
      <Link
        href="/"
        className="inline-flex items-center gap-2 text-small text-muted hover:text-text"
      >
        <LogoMark size={22} /> Applyvue
      </Link>
      <h1 className="mt-6 text-display font-semibold tracking-[-0.02em]">Try the demo</h1>
      <p className="mt-3 text-body leading-relaxed text-muted">
        Look around as Maya, a made-up Flutter freelancer: 25 applications at every stage, five
        projects in her library, and three deal packs, one of them signed. Change anything you like.
      </p>
      <ul className="mt-4 list-disc space-y-1.5 pl-5 text-small">
        <li>Shared with other visitors, and reset every hour.</li>
        <li>AI uses a free stand-in, so drafts and edits are simple on purpose.</li>
        <li>Nothing is emailed, and uploads are off.</li>
      </ul>
      {(busy || failed) && (
        <p role="alert" className="mt-4 text-small text-danger">
          {busy
            ? "Lots of visitors from your network just now. Try again in a few minutes."
            : "The demo didn't open. Try again in a minute."}
        </p>
      )}
      <form action={startDemo} className="mt-6">
        <button
          type="submit"
          className="inline-flex h-10 items-center justify-center rounded-card bg-accent px-4 text-body font-medium text-accent-fg hover:brightness-110"
        >
          Open the demo
        </button>
      </form>
      <p className="mt-3 text-small text-muted">
        Want your own?{" "}
        <Link href="/sign-in" className="underline underline-offset-2 hover:text-text">
          Start free
        </Link>
      </p>
    </main>
  );
}
