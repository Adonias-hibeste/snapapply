import { LogoMark } from "@applyvue/ui/Logo";
import { Button } from "@applyvue/ui/Button";
import { useEffect, useRef, useState } from "react";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";

declare global {
  interface Window {
    onTelegramAuth?: (user: Record<string, unknown>) => void;
  }
}

export function SignIn() {
  const { state, signIn } = useAuth();
  const widget = useRef<HTMLDivElement>(null);
  const [widgetError, setWidgetError] = useState<string | null>(null);

  useEffect(() => {
    window.onTelegramAuth = (user) => void signIn({ widget: user });
    let cancelled = false;
    // The Telegram Login Widget needs the bot's username, and only works on the bot's domain.
    api<{ botUsername: string }>("/config")
      .then(({ botUsername }) => {
        if (cancelled || !widget.current || !botUsername) return;
        const script = document.createElement("script");
        script.src = "https://telegram.org/js/telegram-widget.js?22";
        script.async = true;
        script.dataset.telegramLogin = botUsername;
        script.dataset.size = "large";
        script.dataset.radius = "10";
        script.dataset.onauth = "onTelegramAuth(user)";
        script.dataset.requestAccess = "read";
        widget.current.replaceChildren(script);
      })
      .catch(() => {
        setWidgetError("Can't load Telegram sign-in. Check your connection and reload.");
      });
    return () => {
      cancelled = true;
      delete window.onTelegramAuth;
    };
  }, [signIn]);

  const error = state.kind === "signedOut" ? (state.error ?? widgetError) : null;

  return (
    <main className="grid min-h-dvh place-items-center px-4">
      <div className="w-full max-w-sm rounded-sheet border border-border bg-surface p-8 text-center">
        <LogoMark size={48} className="mx-auto" />
        <h1 className="mt-4 text-title font-semibold tracking-[-0.02em]">Applyvue</h1>
        <p className="mt-1 text-small text-muted">
          A private workspace. Sign in with the Telegram account that owns it.
        </p>
        <div ref={widget} className="mt-6 flex min-h-10 justify-center" />
        {import.meta.env.DEV && (
          <Button variant="ghost" className="mt-3" onClick={() => void signIn("dev")}>
            Sign in for local development
          </Button>
        )}
        {error && (
          <p role="alert" className="mt-4 text-small text-danger">
            {error}
          </p>
        )}
      </div>
    </main>
  );
}
