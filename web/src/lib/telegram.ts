// The parts of the Telegram Mini App API this app uses.
// https://core.telegram.org/bots/webapps#initializing-mini-apps
interface ThemeParams {
  bg_color?: string;
  secondary_bg_color?: string;
  section_bg_color?: string;
  text_color?: string;
  hint_color?: string;
  section_separator_color?: string;
}

interface WebApp {
  initData: string;
  colorScheme: "light" | "dark";
  themeParams: ThemeParams;
  ready(): void;
  expand(): void;
  onEvent(event: "themeChanged", handler: () => void): void;
  HapticFeedback?: { selectionChanged(): void };
}

declare global {
  interface Window {
    Telegram?: { WebApp?: WebApp };
  }
}

export const telegram = (): WebApp | undefined => window.Telegram?.WebApp;

// Outside Telegram the script still loads, but initData is empty.
export const inTelegram = (): boolean => Boolean(telegram()?.initData);

// Telegram's neutral colours replace ours, so the app looks native in the user's Telegram theme.
// The accent stays SnapApply amber.
function applyTheme(app: WebApp): void {
  const style = document.documentElement.style;
  const p = app.themeParams;
  const set = (name: string, value: string | undefined) => {
    if (value) style.setProperty(name, value);
  };
  document.documentElement.dataset.theme = app.colorScheme;
  set("--bg", p.secondary_bg_color ?? p.bg_color);
  set("--surface", p.section_bg_color ?? p.bg_color);
  set("--surface-2", p.bg_color);
  set("--text", p.text_color);
  set("--text-muted", p.hint_color);
  set("--border", p.section_separator_color);
}

export function startTelegram(): void {
  const app = telegram();
  if (!app?.initData) return;
  app.ready();
  app.expand();
  applyTheme(app);
  app.onEvent("themeChanged", () => {
    applyTheme(app);
  });
}

export const haptic = (): void => {
  telegram()?.HapticFeedback?.selectionChanged();
};
