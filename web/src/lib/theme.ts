import { inTelegram } from "./telegram";

export type ThemeChoice = "system" | "light" | "dark";

const KEY = "snapapply.theme";

// Storage can be blocked, for example in a private window, so every access is guarded.
export function savedTheme(): ThemeChoice {
  try {
    const value = localStorage.getItem(KEY);
    return value === "light" || value === "dark" ? value : "system";
  } catch {
    return "system";
  }
}

export function applyThemeChoice(choice: ThemeChoice): void {
  // Inside Telegram the theme always follows Telegram.
  if (inTelegram()) return;
  if (choice === "system") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = choice;
  try {
    localStorage.setItem(KEY, choice);
  } catch {
    // The choice still applies for this visit.
  }
}
