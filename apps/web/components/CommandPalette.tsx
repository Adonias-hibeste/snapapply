"use client";

import {
  CornerDownLeft,
  FileText,
  LogOut,
  Monitor,
  Moon,
  Plus,
  Search,
  Sun,
  type LucideIcon,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { cx } from "@applyvue/ui/cx";
import { setTheme, type Theme } from "@/lib/app/actions";
import { signOut } from "@/lib/auth/actions";
import { SCREENS } from "./nav";
import { applyTheme } from "./ThemeSwitch";

export interface PaletteApp {
  id: string;
  title: string;
  subtitle: string;
}

interface Command {
  id: string;
  label: string;
  hint?: string;
  group: "Go to" | "Applications" | "Theme" | "Account";
  icon: LucideIcon;
  run: () => void;
}

export const OPEN_PALETTE = "applyvue:palette";

function matches(text: string, query: string) {
  const hay = text.toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((w) => hay.includes(w));
}

// Cmd/Ctrl+K anywhere in the app: jump to a screen or an application, switch theme, sign out.
export function CommandPalette({ apps }: { apps: PaletteApp[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const restore = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // The proposal editor takes ⌘K for its AI commands while the cursor is in it.
      if (e.defaultPrevented) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((v) => !v);
      }
    };
    const onOpen = () => {
      setOpen(true);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener(OPEN_PALETTE, onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener(OPEN_PALETTE, onOpen);
    };
  }, []);

  useEffect(() => {
    if (open) {
      restore.current = document.activeElement as HTMLElement | null;
      setQuery("");
      setActive(0);
      requestAnimationFrame(() => input.current?.focus());
    } else {
      restore.current?.focus();
    }
  }, [open]);

  const commands = useMemo<Command[]>(() => {
    const go = (href: string) => () => {
      router.push(href);
    };
    const theme = (t: Theme) => () => {
      applyTheme(t);
      void setTheme(t);
    };
    return [
      {
        id: "new-job",
        label: "New job",
        hint: "Paste, link or screenshot",
        group: "Go to",
        icon: Plus,
        run: go("/app/jobs/new"),
      },
      ...SCREENS.map((s) => ({
        id: s.href,
        label: s.label,
        group: "Go to" as const,
        icon: s.icon,
        run: go(s.href),
      })),
      ...apps.map((a) => ({
        id: a.id,
        label: a.title,
        hint: a.subtitle,
        group: "Applications" as const,
        icon: FileText,
        run: go(`/app/applications/${a.id}`),
      })),
      { id: "light", label: "Light theme", group: "Theme", icon: Sun, run: theme("light") },
      { id: "dark", label: "Dark theme", group: "Theme", icon: Moon, run: theme("dark") },
      {
        id: "system",
        label: "Match the system theme",
        group: "Theme",
        icon: Monitor,
        run: theme("system"),
      },
      {
        id: "signout",
        label: "Sign out",
        group: "Account",
        icon: LogOut,
        run: () => void signOut(),
      },
    ];
  }, [apps, router]);

  const results = useMemo(() => {
    const q = query.trim();
    const found = commands.filter((c) => matches(`${c.label} ${c.hint ?? ""} ${c.group}`, q));
    // With no query, show screens and the most recent applications, not the whole list.
    return q
      ? found.slice(0, 50)
      : found
          .filter((c) => c.group !== "Applications")
          .concat(found.filter((c) => c.group === "Applications").slice(0, 5));
  }, [commands, query]);

  const run = (c: Command | undefined) => {
    if (!c) return;
    setOpen(false);
    c.run();
  };

  let lastGroup = "";
  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-start justify-center px-4 pt-[12vh]">
          <motion.div
            className="absolute inset-0 bg-black/45"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.12 }}
            onClick={() => {
              setOpen(false);
            }}
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Command menu"
            initial={{ opacity: 0, y: -8, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.98 }}
            transition={{ duration: 0.14, ease: "easeOut" }}
            className="relative w-full max-w-lg overflow-hidden rounded-sheet border border-border bg-surface shadow-2xl shadow-black/40"
            onKeyDown={(e) => {
              if (e.key === "Escape") setOpen(false);
              else if (e.key === "ArrowDown") {
                e.preventDefault();
                setActive((i) => Math.min(i + 1, results.length - 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActive((i) => Math.max(i - 1, 0));
              } else if (e.key === "Enter") {
                e.preventDefault();
                run(results[active]);
              }
            }}
          >
            <div className="flex items-center gap-2 border-b border-border px-4">
              <Search size={16} className="text-muted" aria-hidden />
              <input
                ref={input}
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setActive(0);
                }}
                placeholder="Search applications or type a command"
                aria-label="Search applications or type a command"
                role="combobox"
                aria-expanded="true"
                aria-controls="palette-results"
                aria-activedescendant={results[active] ? `cmd-${results[active].id}` : undefined}
                className="h-12 flex-1 bg-transparent text-body outline-none placeholder:text-muted"
              />
              <kbd className="rounded-input border border-border px-1.5 text-caption text-muted">
                Esc
              </kbd>
            </div>
            <ul id="palette-results" role="listbox" className="max-h-[50vh] overflow-y-auto p-1.5">
              {results.length === 0 && (
                <li className="px-3 py-6 text-center text-small text-muted">Nothing matches.</li>
              )}
              {results.map((c, i) => {
                const header = c.group !== lastGroup;
                lastGroup = c.group;
                const Icon = c.icon;
                return (
                  <li key={c.id} role="presentation">
                    {header && (
                      <p className="px-2.5 pt-2 pb-1 text-caption font-medium text-muted">
                        {c.group}
                      </p>
                    )}
                    <div
                      id={`cmd-${c.id}`}
                      role="option"
                      aria-selected={i === active}
                      onMouseMove={() => {
                        setActive(i);
                      }}
                      onClick={() => {
                        run(c);
                      }}
                      className={cx(
                        "flex h-10 cursor-pointer items-center gap-3 rounded-input px-2.5 text-small",
                        i === active ? "bg-surface-2 text-text" : "text-text/90",
                      )}
                    >
                      <Icon
                        size={16}
                        strokeWidth={1.75}
                        className="shrink-0 text-muted"
                        aria-hidden
                      />
                      <span className="truncate">{c.label}</span>
                      {c.hint && <span className="truncate text-caption text-muted">{c.hint}</span>}
                      {i === active && (
                        <CornerDownLeft
                          size={14}
                          className="ml-auto shrink-0 text-muted"
                          aria-hidden
                        />
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
