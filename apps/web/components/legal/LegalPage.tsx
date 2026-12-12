// The frame shared by Privacy, Terms and Refunds (M7 step 4): logo back to the home page, title,
// last-updated date, the prose, and links between the three.
import type { ReactNode } from "react";
import Link from "next/link";
import { LogoMark } from "@applyvue/ui/Logo";

export function LegalH({ id, children }: { id: string; children: ReactNode }) {
  return (
    <h2 id={id} className="mt-10 scroll-mt-6 text-heading font-semibold tracking-[-0.01em]">
      {children}
    </h2>
  );
}

export function LegalPage({
  title,
  updated,
  children,
}: {
  title: string;
  updated: string;
  children: ReactNode;
}) {
  return (
    <main className="mx-auto w-full max-w-3xl px-5 py-10 text-body leading-relaxed [&_li]:mt-1.5 [&_p]:mt-3 [&_ul]:mt-3 [&_ul]:list-disc [&_ul]:pl-5">
      <Link
        href="/"
        className="inline-flex items-center gap-2 text-small text-muted hover:text-text"
      >
        <LogoMark size={22} /> Applyvue
      </Link>
      <h1 className="mt-6 text-display font-semibold tracking-[-0.02em]">{title}</h1>
      <p className="text-small text-muted">Last updated {updated}</p>
      {children}
      <LegalFooter />
    </main>
  );
}

export function LegalFooter() {
  return (
    <nav
      aria-label="Legal"
      className="mt-12 flex flex-wrap gap-x-5 gap-y-2 border-t border-border pt-5 text-small text-muted"
    >
      <Link href="/" className="hover:text-text">
        Home
      </Link>
      <Link href="/privacy" className="hover:text-text">
        Privacy
      </Link>
      <Link href="/terms" className="hover:text-text">
        Terms
      </Link>
      <Link href="/refunds" className="hover:text-text">
        Refunds
      </Link>
    </nav>
  );
}
