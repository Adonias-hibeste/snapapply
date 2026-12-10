"use client";

import { AlarmClock, Columns3, GitBranch, Inbox, List, Search, Send, X } from "lucide-react";
import { AnimatePresence, LayoutGroup, motion } from "motion/react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState, type DragEvent, type MouseEvent } from "react";
import { cx } from "@applyvue/ui/cx";
import { StateMessage } from "@applyvue/ui/feedback";
import { FitRing } from "@applyvue/ui/FitRing";
import { rise } from "@applyvue/ui/motion";
import { ApplicationDrawer } from "@/components/ApplicationDrawer";
import { StageBadge, StageMenu } from "@/components/StageMenu";
import { useStageChange } from "@/components/useStageChange";
import type { AppSummary } from "@/lib/data/applications";
import { shortDate } from "@/lib/format";
import { CHANNELS, LOST_REASONS, STAGE_LABELS, type LostReason, type Stage } from "@/lib/stages";
import {
  NO_FILTERS,
  applyFilters,
  isFiltered,
  readFilters,
  writeFilters,
  type Filters,
} from "@/lib/tracker/filters";

type View = "board" | "list";
const VIEW_KEY = "applyvue.view";

function savedView(): View {
  try {
    return localStorage.getItem(VIEW_KEY) === "list" ? "list" : "board";
  } catch {
    return "board";
  }
}

/** A plain click opens the drawer; ⌘, Ctrl, Shift and middle clicks open the page as usual. */
const plainClick = (e: MouseEvent) =>
  e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;

// Viewed sits with Sent so the whole board fits a laptop screen.
const COLUMNS: { key: string; label: string; stages: Stage[] }[] = [
  { key: "drafted", label: "Drafted", stages: ["drafted"] },
  { key: "sent", label: "Sent", stages: ["sent", "viewed"] },
  { key: "replied", label: "Replied", stages: ["replied"] },
  { key: "interview", label: "Interview", stages: ["interview"] },
  { key: "won", label: "Won", stages: ["won"] },
  { key: "lost", label: "Lost", stages: ["lost"] },
];

export function Tracker({
  apps: initial,
  telegramLinked,
}: {
  apps: AppSummary[];
  telegramLinked: boolean;
}) {
  const { items, change } = useStageChange(initial);
  const [view, setView] = useState<View>("board");
  const pathname = usePathname();
  const params = useSearchParams();
  const filters = useMemo(() => readFilters(new URLSearchParams(params)), [params]);
  // Typing updates the box at once; the address bar follows.
  const [search, setSearch] = useState(filters.q);
  const open = params.get("open");
  // The saved view is read after the first render, so the server and the browser agree.
  useEffect(() => {
    setView(savedView());
  }, []);

  const navigate = useCallback(
    (next: URLSearchParams, push = false) => {
      const query = next.toString();
      const url = query ? `${pathname}?${query}` : pathname;
      // The browser's own history API: Next keeps useSearchParams in step without asking the
      // server for the page again, so typing in search stays instant.
      if (push) window.history.pushState(null, "", url);
      else window.history.replaceState(null, "", url);
    },
    [pathname],
  );
  const setFilters = (f: Filters) => {
    navigate(writeFilters(new URLSearchParams(params), f));
  };
  // Opening pushes a history entry, so Back closes the drawer.
  const openDrawer = (id: string) => {
    const next = new URLSearchParams(params);
    next.set("open", id);
    navigate(next, true);
  };
  const closeDrawer = useCallback(() => {
    const next = new URLSearchParams(params);
    next.delete("open");
    navigate(next);
  }, [params, navigate]);

  const live = { ...filters, q: search };
  const apps = applyFilters(items, live);
  const platforms = useMemo(() => [...new Set(items.map((a) => a.channel))].sort(), [items]);
  const drawerApp = open ? items.find((a) => a.id === open) : undefined;

  const choose = (next: View) => {
    setView(next);
    try {
      localStorage.setItem(VIEW_KEY, next);
    } catch {
      // Private mode: the choice lasts for this visit only.
    }
  };

  if (initial.length === 0) {
    return (
      <StateMessage icon={Inbox} title="No applications yet">
        {telegramLinked
          ? "Add a job with New job, or send a post or a screenshot to the Applyvue bot."
          : "Add a job with New job. You can also connect Telegram in Settings and send posts to the bot."}
      </StateMessage>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative min-w-0 flex-1 sm:max-w-xs">
          <span className="sr-only">Search applications</span>
          <Search
            size={16}
            strokeWidth={1.75}
            className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted"
            aria-hidden
          />
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setFilters({ ...filters, q: e.target.value });
            }}
            placeholder="Search role, company, person"
            className="h-9 w-full rounded-card border border-border bg-surface pr-3 pl-9 text-body placeholder:text-muted focus:border-accent focus:outline-none"
          />
        </label>
        <select
          aria-label="Platform"
          value={filters.platform ?? ""}
          onChange={(e) => {
            setFilters({ ...filters, platform: e.target.value || null });
          }}
          className="h-9 rounded-card border border-border bg-surface px-2 text-small"
        >
          <option value="">All platforms</option>
          {platforms.map((p) => (
            <option key={p} value={p}>
              {CHANNELS[p] ?? p}
            </option>
          ))}
        </select>
        <select
          aria-label="Fit"
          value={filters.fit ?? ""}
          onChange={(e) => {
            setFilters({ ...filters, fit: (e.target.value || null) as Filters["fit"] });
          }}
          className="h-9 rounded-card border border-border bg-surface px-2 text-small"
        >
          <option value="">Any fit</option>
          <option value="70">Fit 70+</option>
          <option value="50">Fit 50+</option>
          <option value="none">Not scored</option>
        </select>
        <button
          type="button"
          aria-pressed={filters.due}
          onClick={() => {
            setFilters({ ...filters, due: !filters.due });
          }}
          className={cx(
            "inline-flex h-9 items-center gap-1.5 rounded-card border px-3 text-small",
            filters.due
              ? "border-accent/60 bg-accent/10 text-text"
              : "border-border bg-surface text-muted hover:text-text",
          )}
        >
          <AlarmClock size={14} aria-hidden /> Follow-up due
        </button>
        {isFiltered(live) && (
          <button
            type="button"
            onClick={() => {
              setSearch("");
              setFilters(NO_FILTERS);
            }}
            className="inline-flex h-9 items-center gap-1 px-2 text-small text-muted hover:text-text"
          >
            <X size={14} aria-hidden /> Clear
            <span className="num">
              ({apps.length} of {items.length})
            </span>
          </button>
        )}
        <div
          role="radiogroup"
          aria-label="View"
          className="ml-auto flex rounded-card border border-border bg-surface p-0.5"
        >
          {(
            [
              ["board", "Board", Columns3],
              ["list", "List", List],
            ] as const
          ).map(([value, label, Icon]) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={view === value}
              onClick={() => {
                choose(value);
              }}
              className={cx(
                "relative flex h-8 items-center gap-1.5 rounded-input px-3 text-small font-medium transition-colors",
                view === value ? "text-text" : "text-muted hover:text-text",
              )}
            >
              {view === value && (
                <motion.span
                  layoutId="view-pill"
                  className="absolute inset-0 rounded-input bg-surface-2"
                  transition={{ type: "spring", stiffness: 500, damping: 38 }}
                />
              )}
              <Icon size={15} strokeWidth={1.75} className="relative" aria-hidden />
              <span className="relative">{label}</span>
            </button>
          ))}
        </div>
      </div>

      {apps.length === 0 ? (
        <StateMessage icon={Search} title="Nothing matches">
          {search.trim()
            ? `No application mentions “${search.trim()}” with these filters.`
            : "No application matches these filters."}
        </StateMessage>
      ) : view === "board" ? (
        <Board apps={apps} onChange={change} onOpen={openDrawer} />
      ) : (
        <ListView apps={apps} onChange={change} onOpen={openDrawer} />
      )}
      <AnimatePresence>
        {drawerApp && (
          <ApplicationDrawer
            key={drawerApp.id}
            id={drawerApp.id}
            stage={drawerApp.stage}
            lostReason={drawerApp.lostReason}
            onClose={closeDrawer}
            onChange={(stage, reason) => {
              change(drawerApp.id, stage, reason);
            }}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

type OnChange = (id: string, stage: Stage, lostReason?: LostReason) => void;
type OnOpen = (id: string) => void;

function Board({
  apps,
  onChange,
  onOpen,
}: {
  apps: AppSummary[];
  onChange: OnChange;
  onOpen: OnOpen;
}) {
  const [over, setOver] = useState<string | null>(null);
  // A card dropped on Lost waits here until the owner says how it ended.
  const [closing, setClosing] = useState<string | null>(null);

  const drop = (column: (typeof COLUMNS)[number]) => (e: DragEvent) => {
    e.preventDefault();
    setOver(null);
    const id = e.dataTransfer.getData("text/applyvue-id");
    const app = apps.find((a) => a.id === id);
    const target = column.stages[0];
    if (!app || !target || column.stages.includes(app.stage)) return;
    if (target === "lost") setClosing(id);
    else onChange(id, target);
  };

  return (
    <LayoutGroup>
      <div className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-4 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8 xl:grid xl:grid-cols-6 xl:overflow-visible">
        {COLUMNS.map((column) => {
          const cards = apps.filter((a) => column.stages.includes(a.stage));
          return (
            <section
              key={column.key}
              aria-label={column.label}
              onDragOver={(e) => {
                e.preventDefault();
                setOver(column.key);
              }}
              onDragLeave={() => {
                setOver((s) => (s === column.key ? null : s));
              }}
              onDrop={drop(column)}
              className={cx(
                "flex w-[248px] shrink-0 snap-start flex-col gap-2 rounded-card p-1.5 transition-colors duration-150 xl:w-auto xl:min-w-0",
                over === column.key ? "bg-accent/10 ring-1 ring-accent/50" : "bg-surface-2/40",
              )}
            >
              <header className="flex items-center gap-2 px-1.5 pt-1 pb-0.5">
                <h2 className="text-small font-semibold">{column.label}</h2>
                <span className="num rounded-input bg-surface-2 px-1.5 text-caption text-muted">
                  {cards.length}
                </span>
              </header>
              <AnimatePresence>
                {column.key === "lost" && closing && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: "auto" }}
                    exit={{ opacity: 0, height: 0 }}
                    className="overflow-hidden"
                  >
                    <div className="flex flex-col gap-1.5 rounded-card border border-accent/50 bg-surface p-2">
                      <p className="px-1 text-caption text-muted">How did it end?</p>
                      <div className="grid grid-cols-2 gap-1.5">
                        {(Object.keys(LOST_REASONS) as LostReason[]).map((r) => (
                          <button
                            key={r}
                            type="button"
                            onClick={() => {
                              onChange(closing, "lost", r);
                              setClosing(null);
                            }}
                            className="h-8 rounded-input border border-border text-small font-medium hover:bg-surface-2"
                          >
                            {LOST_REASONS[r]}
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setClosing(null);
                        }}
                        className="h-7 text-caption text-muted hover:text-text"
                      >
                        Cancel
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
              <AnimatePresence mode="popLayout">
                {cards.map((app, i) => (
                  <BoardCard key={app.id} app={app} index={i} onOpen={onOpen} />
                ))}
              </AnimatePresence>
              {cards.length === 0 && (
                <p className="rounded-input border border-dashed border-border px-3 py-6 text-center text-caption text-muted">
                  Drop here
                </p>
              )}
            </section>
          );
        })}
      </div>
    </LayoutGroup>
  );
}

function BoardCard({ app, index, onOpen }: { app: AppSummary; index: number; onOpen: OnOpen }) {
  return (
    <motion.div
      layout
      layoutId={app.id}
      variants={rise}
      initial="hidden"
      animate="show"
      exit={{ opacity: 0, scale: 0.97 }}
      custom={index}
      transition={{ type: "spring", stiffness: 420, damping: 36 }}
    >
      <Link
        href={`/app/applications/${app.id}`}
        draggable
        onClick={(e) => {
          if (!plainClick(e)) return;
          e.preventDefault();
          onOpen(app.id);
        }}
        onDragStart={(e: DragEvent) => {
          e.dataTransfer.setData("text/applyvue-id", app.id);
          e.dataTransfer.effectAllowed = "move";
        }}
        className="group block cursor-grab rounded-card border border-border bg-surface p-3 shadow-sm shadow-black/5 transition-[border-color,transform] duration-150 hover:-translate-y-px hover:border-muted/50 active:cursor-grabbing"
      >
        <p className="line-clamp-2 text-body leading-5 font-medium">{app.title}</p>
        <p className="mt-1 truncate text-caption text-muted">{app.subtitle}</p>
        <div className="mt-3 flex items-center gap-2.5 text-caption text-muted">
          <time className="num whitespace-nowrap" dateTime={app.createdAt}>
            {shortDate(app.createdAt)}
          </time>
          {app.versions > 1 && (
            <span className="flex items-center gap-1" title={`${String(app.versions)} versions`}>
              <GitBranch size={12} aria-hidden />
              <span className="num">{app.versions}</span>
            </span>
          )}
          {app.stage === "viewed" && (
            <span className="flex items-center gap-1" title="Viewed">
              <Send size={12} aria-hidden />
              {STAGE_LABELS.viewed}
            </span>
          )}
          <span className="ml-auto flex items-center gap-2">
            {/* Once lost, how it ended matters more than the fit. */}
            {app.stage === "lost" ? (
              <StageBadge stage={app.stage} lostReason={app.lostReason} />
            ) : (
              app.fitScore !== null && <FitRing score={app.fitScore} size={28} />
            )}
          </span>
        </div>
      </Link>
    </motion.div>
  );
}

function ListView({
  apps,
  onChange,
  onOpen,
}: {
  apps: AppSummary[];
  onChange: OnChange;
  onOpen: OnOpen;
}) {
  return (
    <ul className="flex flex-col divide-y divide-border rounded-card border border-border bg-surface">
      {apps.map((app, i) => (
        <motion.li key={app.id} variants={rise} initial="hidden" animate="show" custom={i}>
          <Link
            href={`/app/applications/${app.id}`}
            onClick={(e) => {
              // The stage menu inside the row handles its own clicks.
              if (!plainClick(e) || (e.target as HTMLElement).closest("[data-stage-menu]")) return;
              e.preventDefault();
              onOpen(app.id);
            }}
            className="flex items-center gap-3 px-4 py-3 transition-colors first:rounded-t-card last:rounded-b-card hover:bg-surface-2/60"
          >
            {app.fitScore !== null ? (
              <FitRing score={app.fitScore} size={34} />
            ) : (
              <span className="size-[34px] shrink-0" aria-hidden />
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{app.title}</p>
              <p className="truncate text-small text-muted">{app.subtitle}</p>
            </div>
            <time
              className="num hidden w-16 text-right text-small text-muted sm:block"
              dateTime={app.createdAt}
            >
              {shortDate(app.createdAt)}
            </time>
            <StageMenu
              stage={app.stage}
              lostReason={app.lostReason}
              onChange={(stage, reason) => {
                onChange(app.id, stage, reason);
              }}
            />
          </Link>
        </motion.li>
      ))}
    </ul>
  );
}
