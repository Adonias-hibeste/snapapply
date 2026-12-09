import {
  BellRing,
  ChartColumn,
  Ellipsis,
  Gauge,
  LogOut,
  Monitor,
  Moon,
  Settings,
  SquareKanban,
  Sun,
  X,
  type LucideIcon,
} from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useState, type ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { useAuth } from "../lib/auth";
import { useConfig } from "../lib/queries";
import { haptic, inTelegram } from "../lib/telegram";
import { applyThemeChoice, savedTheme, type ThemeChoice } from "../lib/theme";

export interface Screen {
  path: string;
  label: string;
  icon: LucideIcon;
  // Shown as a bottom tab on phones. The rest sit under "More".
  tab?: boolean;
}

export const SCREENS: Screen[] = [
  { path: "/", label: "Tracker", icon: SquareKanban, tab: true },
  { path: "/follow-ups", label: "Follow-ups", icon: BellRing, tab: true },
  { path: "/stats", label: "Stats", icon: ChartColumn, tab: true },
  { path: "/evals", label: "Evals", icon: Gauge },
  { path: "/settings", label: "Settings", icon: Settings },
];

const THEMES: { value: ThemeChoice; label: string; icon: LucideIcon }[] = [
  { value: "system", label: "System", icon: Monitor },
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
];

const cx = (...parts: (string | false)[]) => parts.filter(Boolean).join(" ");

function NavLink({ screen, compact = false }: { screen: Screen; compact?: boolean }) {
  const [location] = useLocation();
  // An application's page belongs to the tracker.
  const active =
    location === screen.path || (screen.path === "/" && location.startsWith("/applications/"));
  const Icon = screen.icon;
  return (
    <Link
      href={screen.path}
      onClick={haptic}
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

function ThemeSwitch() {
  const [choice, setChoice] = useState(savedTheme);
  useEffect(() => {
    applyThemeChoice(choice);
  }, [choice]);
  if (inTelegram()) return null;
  return (
    <div
      role="radiogroup"
      aria-label="Theme"
      className="flex rounded-card border border-border p-0.5"
    >
      {THEMES.map(({ value, label, icon: Icon }) => (
        <button
          key={value}
          type="button"
          role="radio"
          aria-checked={choice === value}
          aria-label={label}
          title={label}
          onClick={() => {
            setChoice(value);
          }}
          className={cx(
            "grid h-7 flex-1 place-items-center rounded-input transition-colors duration-150",
            choice === value ? "bg-surface-2 text-text" : "text-muted hover:text-text",
          )}
        >
          <Icon size={16} strokeWidth={1.75} aria-hidden />
        </button>
      ))}
    </div>
  );
}

function MoreSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const reduce = useReducedMotion();
  const { signOut } = useAuth();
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
              {SCREENS.filter((s) => !s.tab).map((screen) => (
                <NavLink key={screen.path} screen={screen} />
              ))}
            </nav>
            <div className="mt-4 flex items-center gap-3 border-t border-border pt-4">
              <div className="flex-1">
                <ThemeSwitch />
              </div>
              {!inTelegram() && (
                <button
                  type="button"
                  onClick={() => void signOut()}
                  className="flex h-9 items-center gap-2 rounded-card px-3 text-muted hover:bg-surface-2 hover:text-text"
                >
                  <LogOut size={16} strokeWidth={1.75} aria-hidden />
                  Sign out
                </button>
              )}
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}

function DemoBanner() {
  const config = useConfig();
  if (!config.data?.demo) return null;
  return (
    <p className="border-b border-border bg-accent/10 px-4 py-1.5 text-center text-caption text-text sm:px-6 lg:px-8">
      Demo data. Sam Okello and every company here are fictional.
    </p>
  );
}

export function Shell({ title, children }: { title: string | null; children: ReactNode }) {
  const { signOut } = useAuth();
  const [more, setMore] = useState(false);

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[232px_1fr]">
      <aside className="sticky top-0 hidden h-dvh flex-col gap-6 border-r border-border p-4 lg:flex">
        <div className="flex items-center gap-2 px-3 pt-1">
          <span className="size-5 rounded-input bg-accent" aria-hidden />
          <span className="text-heading font-semibold">SnapApply</span>
        </div>
        <nav aria-label="Main" className="flex flex-1 flex-col gap-1">
          {SCREENS.map((screen) => (
            <NavLink key={screen.path} screen={screen} />
          ))}
        </nav>
        <div className="flex flex-col gap-2">
          <ThemeSwitch />
          {!inTelegram() && (
            <button
              type="button"
              onClick={() => void signOut()}
              className="flex h-9 items-center gap-3 rounded-card px-3 text-muted hover:bg-surface-2 hover:text-text"
            >
              <LogOut size={16} strokeWidth={1.75} aria-hidden />
              Sign out
            </button>
          )}
        </div>
      </aside>

      <div className="flex min-w-0 flex-col pb-[calc(64px+env(safe-area-inset-bottom))] lg:pb-0">
        <DemoBanner />
        {title && (
          <header className="px-4 pt-6 pb-4 sm:px-6 lg:px-8 lg:pt-10">
            <h1 className="text-title font-semibold lg:text-display">{title}</h1>
          </header>
        )}
        <main className="w-full max-w-[1280px] flex-1 px-4 pb-8 sm:px-6 lg:px-8">{children}</main>
      </div>

      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-30 flex border-t border-border bg-overlay px-2 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl lg:hidden"
      >
        {SCREENS.filter((s) => s.tab).map((screen) => (
          <NavLink key={screen.path} screen={screen} compact />
        ))}
        <button
          type="button"
          onClick={() => {
            haptic();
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
        onClose={() => {
          setMore(false);
        }}
      />
    </div>
  );
}
