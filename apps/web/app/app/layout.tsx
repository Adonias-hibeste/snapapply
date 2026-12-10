import Link from "next/link";
import type { ReactNode } from "react";
import { LogOut } from "lucide-react";
import { Logo } from "@applyvue/ui/Logo";
import { signOut } from "@/lib/auth/actions";
import { requireUser } from "@/lib/auth/session";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const { user } = await requireUser();
  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-10 border-b border-border bg-bg/85 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-5xl items-center gap-6 px-4">
          <Link href="/app" aria-label="Applyvue home">
            <Logo size={22} />
          </Link>
          <nav aria-label="Main" className="flex gap-1 text-small">
            <Link
              href="/app"
              className="rounded-input px-2.5 py-1.5 text-muted hover:bg-surface-2 hover:text-text"
            >
              Home
            </Link>
            <Link
              href="/app/settings"
              className="rounded-input px-2.5 py-1.5 text-muted hover:bg-surface-2 hover:text-text"
            >
              Settings
            </Link>
          </nav>
          <div className="ml-auto flex items-center gap-3">
            <span className="hidden text-small text-muted sm:inline">{user.email}</span>
            <form action={signOut}>
              <button
                type="submit"
                className="inline-flex h-8 items-center gap-1.5 rounded-input px-2.5 text-small text-muted hover:bg-surface-2 hover:text-text"
              >
                <LogOut size={14} strokeWidth={1.75} aria-hidden />
                Sign out
              </button>
            </form>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-8">{children}</main>
    </div>
  );
}
