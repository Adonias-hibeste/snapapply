"use client";

import { Ellipsis, LogOut, Search, X } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Logo } from "@applyvue/ui/Logo";
import { cx } from "@applyvue/ui/cx";
import { ToastProvider } from "@applyvue/ui/toast";
import type { Theme } from "@/lib/app/actions";
import { signOut } from "@/lib/auth/actions";
import { CommandPalette, OPEN_PALETTE, type PaletteApp } from "./CommandPalette";
import { NotificationBell } from "./NotificationBell";
import { SCREENS, isActive, type Screen } from "./nav";
import { ThemeSwitch } from "./ThemeSwitch";

function NavLink({ screen, compact = false }: { screen: Screen; compact?: boolean }) {
  const active = isActive(screen, usePathname());
  const Icon = screen.icon;
  return (
    <Link
      href={screen.href}
      aria-current={active ? "page" : undefined}
      className={cx(
        "flex items-center rounded-card transition-colors duration-150",
        compact
          ? "min-h-11 flex-1 flex-col justify-center gap-0.5 text-caption"
          : "h-9 gap-3 px-3 text-body",
        active
          ? compact
            ? "text-accent"
            : "bg-surface-2 font-medium text-text"
          : "text-muted hover:text-text",
      )}
    >
      <Icon size={compact ? 20 : 16} strokeWidth={1.75} aria-hidden />
      {screen.label}
    </Link>
  );
}

const openPalette = () => window.dispatchEvent(new Event(OPEN_PALETTE));

function SignOutButton() {
  return (
    <form action={signOut}>
      <button
        type="submit"
        className="flex h-9 w-full items-center gap-3 rounded-card px-3 text-muted hover:bg-surface-2 hover:text-text"
      >
        <LogOut size={16} strokeWidth={1.75} aria-hidden />
        Sign out
      </button>
    </form>
  );
}

function MoreSheet({ open, onClose, theme }: { open: boolean; onClose: () => void; theme: Theme }) {
  const reduce = useReducedMotion();
  useEffect(() => {
    if (!open) return;
    const close = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", close);
    return () => {
      window.removeEventListener("keydown", close);
    };
  }, [open, onClose]);
  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            className="fixed inset-0 z-40 bg-black/40"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            onClick={onClose}
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="More"
            className="fixed inset-x-0 bottom-0 z-50 rounded-t-sheet border-t border-border bg-overlay p-4 pb-[max(16px,env(safe-area-inset-bottom))] backdrop-blur-xl"
            initial={reduce ? false : { y: 16, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={reduce ? { opacity: 0 } : { y: 16, opacity: 0 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
          >
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-heading font-semibold">More</h2>
              <button
                type="button"
                aria-label="Close"
                onClick={onClose}
                className="grid size-9 place-items-center rounded-card text-muted hover:bg-surface-2"
              >
                <X size={20} strokeWidth={1.75} aria-hidden />
              </button>
            </div>
            <nav className="flex flex-col gap-1" onClick={onClose}>
              {SCREENS.filter((s) => !s.tab).map((s) => (
                <NavLink key={s.href} screen={s} />
              ))}
              <button
                type="button"
                onClick={openPalette}
                className="flex h-9 items-center gap-3 rounded-card px-3 text-body text-muted hover:text-text"
              >
                <Search size={16} strokeWidth={1.75} aria-hidden />
                Search
              </button>
            </nav>
            <div className="mt-4 flex items-center gap-3 border-t border-border pt-4">
              <div className="flex-1">
                <ThemeSwitch initial={theme} />
              </div>
              <SignOutButton />
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}

export function Shell({
  email,
  theme,
  apps,
  children,
}: {
  email: string;
  theme: Theme;
  apps: PaletteApp[];
  children: ReactNode;
}) {
  const [more, setMore] = useState(false);
  // One bell at a time (sidebar or phone corner), so it polls once. Unknown until mounted.
  const [desktop, setDesktop] = useState<boolean | null>(null);
  useEffect(() => {
    const query = window.matchMedia("(min-width: 1024px)");
    const update = () => {
      setDesktop(query.matches);
    };
    update();
    query.addEventListener("change", update);
    return () => {
      query.removeEventListener("change", update);
    };
  }, []);
  return (
    <ToastProvider>
      <div className="min-h-dvh lg:grid lg:grid-cols-[232px_1fr]">
        <aside className="sticky top-0 z-40 hidden h-dvh flex-col gap-5 border-r border-border p-4 lg:flex">
          <div className="flex items-center justify-between pl-3">
            <Link href="/app" className="pt-1 text-text" aria-label="Applyvue home">
              <Logo size={24} />
            </Link>
            {desktop === true && <NotificationBell side="left" />}
          </div>
          <button
            type="button"
            onClick={openPalette}
            className="flex h-9 items-center gap-2 rounded-card border border-border bg-surface px-3 text-small text-muted hover:text-text"
          >
            <Search size={15} strokeWidth={1.75} aria-hidden />
            Search
            <kbd className="ml-auto rounded-input border border-border px-1.5 text-caption">⌘K</kbd>
          </button>
          <nav aria-label="Main" className="flex flex-1 flex-col gap-1">
            {SCREENS.map((s) => (
              <NavLink key={s.href} screen={s} />
            ))}
          </nav>
          <div className="flex flex-col gap-2">
            <p className="truncate px-3 text-caption text-muted" title={email}>
              {email}
            </p>
            <ThemeSwitch initial={theme} />
            <SignOutButton />
          </div>
        </aside>

        <div className="flex min-w-0 flex-col pb-[calc(64px+env(safe-area-inset-bottom))] lg:pb-0">
          {/* On phones the sidebar is hidden; the bell sits at the top right instead. */}
          {desktop === false && (
            <div className="fixed top-3 right-3 z-30 rounded-card bg-overlay backdrop-blur-xl lg:hidden">
              <NotificationBell />
            </div>
          )}
          <main className="w-full max-w-[1280px] flex-1 px-4 pt-16 pb-8 sm:px-6 lg:px-8 lg:pt-10">
            {children}
          </main>
        </div>

        <nav
          aria-label="Main"
          className="fixed inset-x-0 bottom-0 z-30 flex border-t border-border bg-overlay px-2 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl lg:hidden"
        >
          {SCREENS.filter((s) => s.tab).map((s) => (
            <NavLink key={s.href} screen={s} compact />
          ))}
          <button
            type="button"
            onClick={() => {
              setMore(true);
            }}
            aria-haspopup="dialog"
            className="flex min-h-11 flex-1 flex-col items-center justify-center gap-0.5 text-caption text-muted hover:text-text"
          >
            <Ellipsis size={20} strokeWidth={1.75} aria-hidden />
            More
          </button>
        </nav>
        <MoreSheet
          open={more}
          theme={theme}
          onClose={() => {
            setMore(false);
          }}
        />
        <CommandPalette apps={apps} />
      </div>
    </ToastProvider>
  );
}
