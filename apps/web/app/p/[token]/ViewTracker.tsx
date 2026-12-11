"use client";

import { useEffect } from "react";

/**
 * Tells the server the page was opened, then how long it was on screen each time it is hidden.
 * Only browsers run this, so link previews in chat apps never count as a view.
 */
export function ViewTracker({ token, base = "/p" }: { token: string; base?: "/p" | "/d" }) {
  useEffect(() => {
    const url = `${base}/${token}/ping`;
    let since = document.visibilityState === "visible" ? Date.now() : null;
    const send = (seconds: number) => {
      const body = JSON.stringify({ seconds });
      if (!navigator.sendBeacon(url, body)) {
        void fetch(url, { method: "POST", body, keepalive: true }).catch(() => undefined);
      }
    };
    send(0);
    const onVisibility = () => {
      if (document.visibilityState === "hidden" && since !== null) {
        send(Math.round((Date.now() - since) / 1000));
        since = null;
      } else if (document.visibilityState === "visible") {
        since = Date.now();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [token, base]);
  return null;
}
