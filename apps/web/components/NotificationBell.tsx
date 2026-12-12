"use client";

import {
  AlarmClock,
  Bell,
  CalendarX,
  Download,
  ListChecks,
  MessageSquare,
  PenLine,
  Trophy,
  CircleAlert,
  Eye,
  FileCheck2,
  Inbox,
  ScanText,
  type LucideIcon,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { cx } from "@applyvue/ui/cx";
import { timeAgo } from "@/lib/format";
import { listNotifications, markNotificationsRead, type Notice } from "@/lib/notifications/actions";

const ICONS: Record<string, { icon: LucideIcon; tone: string }> = {
  proof_viewed: { icon: Eye, tone: "text-info" },
  followup_due: { icon: AlarmClock, tone: "text-accent" },
  draft_ready: { icon: FileCheck2, tone: "text-success" },
  draft_failed: { icon: CircleAlert, tone: "text-danger" },
  job_read: { icon: ScanText, tone: "text-success" },
  job_failed: { icon: CircleAlert, tone: "text-danger" },
  deal_viewed: { icon: Eye, tone: "text-info" },
  deal_commented: { icon: MessageSquare, tone: "text-accent" },
  deal_addons: { icon: ListChecks, tone: "text-info" },
  deal_accepted: { icon: Trophy, tone: "text-success" },
  deal_signed: { icon: PenLine, tone: "text-success" },
  deal_expired: { icon: CalendarX, tone: "text-danger" },
  export_ready: { icon: Download, tone: "text-success" },
};
const POLL_MS = 60_000;

/**
 * The bell: unread count, and the latest 20 in a panel. It checks every minute while the tab is
 * visible and whenever the tab comes back, so news shows up without a reload.
 */
export function NotificationBell({ side = "right" }: { side?: "left" | "right" }) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Notice[] | null>(null);
  const [unread, setUnread] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const pathname = usePathname();

  const load = useCallback(async () => {
    const next = await listNotifications().catch(() => null);
    if (!next) return;
    setItems(next.items);
    setUnread(next.unread);
  }, []);

  useEffect(() => {
    void load();
    const tick = () => {
      if (document.visibilityState === "visible") void load();
    };
    const timer = window.setInterval(tick, POLL_MS);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [load]);

  // A page change closes the panel and picks up anything that page caused.
  useEffect(() => {
    setOpen(false);
    void load();
  }, [pathname, load]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const readOne = (n: Notice) => {
    if (n.read) return;
    setItems((list) => list?.map((x) => (x.id === n.id ? { ...x, read: true } : x)) ?? null);
    setUnread((u) => Math.max(0, u - 1));
    void markNotificationsRead([n.id]);
  };
  const readAll = () => {
    setItems((list) => list?.map((x) => ({ ...x, read: true })) ?? null);
    setUnread(0);
    void markNotificationsRead();
  };

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={unread ? `Notifications, ${String(unread)} unread` : "Notifications"}
        onClick={() => {
          setOpen((v) => !v);
          if (!open) void load();
        }}
        className="relative grid size-9 place-items-center rounded-card text-muted hover:bg-surface-2 hover:text-text"
      >
        <Bell size={18} strokeWidth={1.75} aria-hidden />
        {unread > 0 && (
          <span className="num absolute -top-0.5 -right-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-accent px-1 text-[10px] leading-none font-semibold text-accent-fg">
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            role="dialog"
            aria-label="Notifications"
            initial={{ opacity: 0, y: -4, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.98 }}
            transition={{ duration: 0.12 }}
            className={cx(
              "absolute z-50 mt-2 flex max-h-[70vh] w-[min(360px,calc(100vw-24px))] flex-col overflow-hidden rounded-card border border-border bg-surface shadow-xl shadow-black/20",
              side === "left" ? "left-0 origin-top-left" : "right-0 origin-top-right",
            )}
          >
            <header className="flex items-center justify-between border-b border-border px-4 py-2.5">
              <h2 className="text-small font-semibold">Notifications</h2>
              {unread > 0 && (
                <button
                  type="button"
                  onClick={readAll}
                  className="text-caption font-medium text-accent hover:underline"
                >
                  Mark all read
                </button>
              )}
            </header>
            {items === null ? (
              <p className="px-4 py-6 text-small text-muted" role="status">
                Loading
              </p>
            ) : items.length === 0 ? (
              <p className="flex flex-col items-center gap-2 px-4 py-8 text-center text-small text-muted">
                <Inbox size={20} aria-hidden />
                Nothing yet. Drafts, follow-ups and proof page views show up here.
              </p>
            ) : (
              <ul className="overflow-y-auto">
                {items.map((n) => {
                  const { icon: Icon, tone } = ICONS[n.kind] ?? { icon: Bell, tone: "text-muted" };
                  return (
                    <li key={n.id}>
                      <Link
                        href={n.href}
                        onClick={() => {
                          readOne(n);
                        }}
                        className="flex items-start gap-3 px-4 py-2.5 hover:bg-surface-2/60"
                      >
                        <Icon
                          size={16}
                          strokeWidth={1.75}
                          className={cx("mt-0.5 shrink-0", tone)}
                          aria-hidden
                        />
                        <span
                          className={cx(
                            "line-clamp-2 min-w-0 flex-1 text-small",
                            n.read ? "text-muted" : "font-medium",
                          )}
                        >
                          {n.title}
                        </span>
                        <time
                          className="num shrink-0 text-caption text-muted"
                          dateTime={n.createdAt}
                        >
                          {timeAgo(n.createdAt)}
                        </time>
                        {!n.read && (
                          <span
                            className="mt-1.5 size-2 shrink-0 rounded-full bg-accent"
                            aria-label="Unread"
                          />
                        )}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
