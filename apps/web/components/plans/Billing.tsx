"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@applyvue/ui/Button";
import { PRO_PRICE, type Usage } from "@applyvue/core/plans";
import { billingPortal, finishCheckout, startCheckout } from "@/lib/billing/actions";

// Paddle.js, loaded only when the user opens checkout (M6 step 2). Its event callback is set
// once at Initialize, so it calls whichever handler the current checkout left here.
interface PaddleEvent {
  name?: string;
  data?: { transaction_id?: string };
}
interface PaddleJs {
  Environment: { set(env: "sandbox"): void };
  Initialize(o: { token: string; eventCallback: (e: PaddleEvent) => void }): void;
  Checkout: {
    open(o: { transactionId: string; customer?: { email: string } }): void;
    close(): void;
  };
}
declare global {
  interface Window {
    Paddle?: PaddleJs;
  }
}
let paddle: Promise<PaddleJs> | null = null;
let onEvent: (e: PaddleEvent) => void = () => undefined;

function loadPaddle(token: string, sandbox: boolean): Promise<PaddleJs> {
  paddle ??= new Promise<PaddleJs>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://cdn.paddle.com/paddle/v2/paddle.js";
    script.async = true;
    script.onload = () => {
      const p = window.Paddle;
      if (!p) {
        reject(new Error("Paddle did not load"));
        return;
      }
      if (sandbox) p.Environment.set("sandbox");
      p.Initialize({
        token,
        eventCallback: (e) => {
          onEvent(e);
        },
      });
      resolve(p);
    };
    script.onerror = () => {
      paddle = null;
      reject(new Error("Paddle did not load"));
    };
    document.head.appendChild(script);
  });
  return paddle;
}

const day = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
const wait = (ms: number) =>
  new Promise<void>((res) => {
    window.setTimeout(res, ms);
  });

/** Upgrade (Free) or the subscription and Manage billing (Pro). */
export function Billing({ usage, ready }: { usage: Usage; ready: boolean }) {
  const router = useRouter();
  const [period, setPeriod] = useState<"month" | "year">("year");
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const b = usage.billing;

  // Paddle creates the subscription a moment after payment, so this asks a few times.
  const confirm = async (p: PaddleJs, txn: string) => {
    for (let i = 0; i < 10; i++) {
      const f = await finishCheckout(txn);
      if (!f.ok) {
        setNote({ ok: false, text: f.error });
        return;
      }
      if (f.done) {
        p.Checkout.close();
        setNote({ ok: true, text: "You're on Pro. Thank you." });
        router.refresh();
        return;
      }
      await wait(2000);
    }
    setNote({ ok: true, text: "Paid. Pro switches on within a minute; reload to see it." });
  };

  const upgrade = () => {
    setNote(null);
    start(async () => {
      const r = await startCheckout(period);
      if (!r.ok) {
        setNote({ ok: false, text: r.error });
        return;
      }
      try {
        const p = await loadPaddle(r.token, r.sandbox);
        onEvent = (e) => {
          if (e.name !== "checkout.completed") return;
          setNote({ ok: true, text: "Payment received. Switching you to Pro…" });
          void confirm(p, e.data?.transaction_id ?? r.transactionId);
        };
        p.Checkout.open({
          transactionId: r.transactionId,
          ...(r.email ? { customer: { email: r.email } } : {}),
        });
      } catch {
        setNote({ ok: false, text: "Checkout didn't load. Check your connection and try again." });
      }
    });
  };

  const manage = () => {
    setNote(null);
    start(async () => {
      const r = await billingPortal();
      if (r.ok) window.location.assign(r.url);
      else setNote({ ok: false, text: r.error });
    });
  };

  let body: React.ReactNode = null;
  if (usage.plan === "pro" && b) {
    const text =
      b.status === "past_due"
        ? "Your last payment didn't go through. Paddle will try again; update your card to keep Pro."
        : b.cancel_at
          ? `Pro ends on ${day(b.cancel_at)}. Until then everything stays as it is.`
          : `Paid ${b.interval === "year" ? "yearly" : "monthly"}${b.period_end ? `, renews on ${day(b.period_end)}` : ""}.`;
    body = (
      <>
        <p className={b.status === "past_due" ? "text-danger" : "text-muted"}>{text}</p>
        <div>
          <Button onClick={manage} disabled={pending || !ready}>
            Manage billing
          </Button>
        </div>
      </>
    );
  } else if (usage.plan === "free") {
    body = ready ? (
      <div className="flex flex-wrap items-center gap-3">
        <div role="radiogroup" aria-label="Billing period" className="flex flex-wrap gap-3">
          {(["month", "year"] as const).map((i) => (
            <label key={i} className="flex items-center gap-1.5">
              <input
                type="radio"
                name="billing-period"
                checked={period === i}
                onChange={() => {
                  setPeriod(i);
                }}
              />
              {i === "month"
                ? `$${String(PRO_PRICE.monthly)} monthly`
                : `$${String(PRO_PRICE.yearly)} yearly (2 months free)`}
            </label>
          ))}
        </div>
        <Button variant="primary" onClick={upgrade} disabled={pending}>
          Upgrade to Pro
        </Button>
      </div>
    ) : (
      <p className="text-caption text-muted">Billing isn't set up on this server yet.</p>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      {body}
      {note && (
        <p role={note.ok ? "status" : "alert"} className={note.ok ? "text-muted" : "text-danger"}>
          {note.text}
        </p>
      )}
    </div>
  );
}
