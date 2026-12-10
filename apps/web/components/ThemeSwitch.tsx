"use client";

import { Monitor, Moon, Sun, type LucideIcon } from "lucide-react";
import { useState, useTransition } from "react";
import { cx } from "@applyvue/ui/cx";
import { setTheme, type Theme } from "@/lib/app/actions";

const THEMES: { value: Theme; label: string; icon: LucideIcon }[] = [
  { value: "system", label: "System", icon: Monitor },
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
];

// Applies the theme on the page at once, and saves it in a cookie so the next load starts right.
export function applyTheme(theme: Theme) {
  if (theme === "system") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
}

export function ThemeSwitch({ initial }: { initial: Theme }) {
  const [choice, setChoice] = useState(initial);
  const [, start] = useTransition();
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
            applyTheme(value);
            start(() => setTheme(value));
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
