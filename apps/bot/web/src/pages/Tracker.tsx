import { CircleAlert, Columns3, GitBranch, Inbox, List, Search } from "lucide-react";
import { AnimatePresence, LayoutGroup, motion } from "motion/react";
import { useMemo, useState, type DragEvent } from "react";
import { Link } from "wouter";
import { cx } from "@applyvue/ui/cx";
import { FitRing } from "@applyvue/ui/FitRing";
import { rise } from "@applyvue/ui/motion";
import { STATUS_LABELS, StatusBadge, StatusMenu } from "../components/status";
import { Button } from "@applyvue/ui/Button";
import { Skeleton, StateMessage } from "@applyvue/ui/feedback";
import { type Application, type Status } from "../lib/api";
import { appSubtitle, appTitle, shortDate } from "../lib/format";
import { useApplications, useSetStatus } from "../lib/queries";

type View = "board" | "list";
const VIEW_KEY = "applyvue.view";

function savedView(): View {
  try {
    return localStorage.getItem(VIEW_KEY) === "list" ? "list" : "board";
  } catch {
    return "board";
  }
}

function matches(app: Application, query: string): boolean {
  if (!query) return true;
  const haystack = [app.role, app.company, app.contact, app.preview].join(" ").toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .every((word) => haystack.includes(word));
}

export function Tracker() {
  const query = useApplications();
  const [view, setView] = useState(savedView);
  const [search, setSearch] = useState("");
  const apps = useMemo(
    () => (query.data?.applications ?? []).filter((a) => matches(a, search.trim())),
    [query.data, search],
  );

  const choose = (next: View) => {
    setView(next);
    try {
      localStorage.setItem(VIEW_KEY, next);
    } catch {
      // Private mode: the choice lasts for this visit only.
    }
  };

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
            }}
            placeholder="Search role, company, person"
            className="h-9 w-full rounded-card border border-border bg-surface pr-3 pl-9 text-body placeholder:text-muted focus:border-accent focus:outline-none"
          />
        </label>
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

      {query.isPending ? (
        <Loading view={view} />
      ) : query.isError ? (
        <StateMessage
          icon={CircleAlert}
          tone="danger"
          title="Couldn't load applications"
          action={<Button onClick={() => void query.refetch()}>Try again</Button>}
        >
          {query.error.message}
        </StateMessage>
      ) : query.data.applications.length === 0 ? (
        <StateMessage icon={Inbox} title="No applications yet">
          Send a job post or a request to the Applyvue bot. Every draft shows up here.
        </StateMessage>
      ) : apps.length === 0 ? (
        <StateMessage icon={Search} title="Nothing matches">
          No application mentions “{search}”.
        </StateMessage>
      ) : view === "board" ? (
        <Board apps={apps} />
      ) : (
        <ListView apps={apps} />
      )}
    </div>
  );
}

function Loading({ view }: { view: View }) {
  if (view === "list") {
    return (
      <ul className="flex flex-col gap-2" aria-label="Loading applications">
        {[0, 1, 2, 3].map((i) => (
          <li key={i} className="rounded-card border border-border bg-surface p-4">
            <Skeleton className="h-4 w-2/5" />
            <Skeleton className="mt-2 h-3 w-1/4" />
          </li>
        ))}
      </ul>
    );
  }
  return (
    <div className="flex gap-3 overflow-hidden" aria-label="Loading applications">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="w-64 shrink-0 space-y-2">
          <Skeleton className="h-5 w-24" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      ))}
    </div>
  );
}

// Rejected and No reply share one column, so the whole board fits a laptop screen.
const COLUMNS: { key: string; label: string; statuses: Status[] }[] = [
  ...(["drafted", "sent", "replied", "interview", "offer"] as const).map((s) => ({
    key: s,
    label: STATUS_LABELS[s],
    statuses: [s],
  })),
  { key: "closed", label: "Closed", statuses: ["rejected", "no_reply"] },
];

function Board({ apps }: { apps: Application[] }) {
  const setStatus = useSetStatus();
  const [over, setOver] = useState<string | null>(null);
  // A card dropped on Closed waits here until the owner says how it ended.
  const [closing, setClosing] = useState<string | null>(null);

  const drop = (column: (typeof COLUMNS)[number]) => (e: DragEvent) => {
    e.preventDefault();
    setOver(null);
    const id = e.dataTransfer.getData("text/applyvue-id");
    const app = apps.find((a) => a.id === id);
    if (!app || column.statuses.includes(app.status)) return;
    if (column.statuses.length > 1) setClosing(id);
    else if (column.statuses[0]) setStatus.mutate({ id, status: column.statuses[0] });
  };

  return (
    <LayoutGroup>
      <div className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-4 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8 xl:grid xl:grid-cols-6 xl:overflow-visible">
        {COLUMNS.map((column) => {
          const cards = apps.filter((a) => column.statuses.includes(a.status));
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
                {column.key === "closed" && closing && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: "auto" }}
                    exit={{ opacity: 0, height: 0 }}
                    className="overflow-hidden"
                  >
                    <div className="flex flex-col gap-1.5 rounded-card border border-accent/50 bg-surface p-2">
                      <p className="px-1 text-caption text-muted">How did it end?</p>
                      <div className="flex gap-1.5">
                        {(["rejected", "no_reply"] as const).map((status) => (
                          <button
                            key={status}
                            type="button"
                            onClick={() => {
                              setStatus.mutate({ id: closing, status });
                              setClosing(null);
                            }}
                            className="h-8 flex-1 rounded-input border border-border text-small font-medium hover:bg-surface-2"
                          >
                            {STATUS_LABELS[status]}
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
                  <BoardCard key={app.id} app={app} index={i} />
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

function BoardCard({ app, index }: { app: Application; index: number }) {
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
        href={`/applications/${app.id}`}
        draggable
        onDragStart={(e: DragEvent) => {
          e.dataTransfer.setData("text/applyvue-id", app.id);
          e.dataTransfer.effectAllowed = "move";
        }}
        className="group block cursor-grab rounded-card border border-border bg-surface p-3 shadow-sm shadow-black/5 transition-[border-color,transform] duration-150 hover:-translate-y-px hover:border-muted/50 active:cursor-grabbing"
      >
        <p className="line-clamp-2 text-body leading-5 font-medium">{appTitle(app)}</p>
        <p className="mt-1 truncate text-caption text-muted">{appSubtitle(app)}</p>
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
          <span className="ml-auto flex items-center gap-2">
            {/* Once closed, how it ended matters more than the fit. */}
            {app.status === "rejected" || app.status === "no_reply" ? (
              <StatusBadge status={app.status} />
            ) : (
              app.fitScore !== null && <FitRing score={app.fitScore} size={28} />
            )}
          </span>
        </div>
      </Link>
    </motion.div>
  );
}

function ListView({ apps }: { apps: Application[] }) {
  const setStatus = useSetStatus();
  return (
    <ul className="flex flex-col divide-y divide-border rounded-card border border-border bg-surface">
      {apps.map((app, i) => (
        <motion.li key={app.id} variants={rise} initial="hidden" animate="show" custom={i}>
          <Link
            href={`/applications/${app.id}`}
            className="flex items-center gap-3 px-4 py-3 transition-colors first:rounded-t-card last:rounded-b-card hover:bg-surface-2/60"
          >
            {app.fitScore !== null ? (
              <FitRing score={app.fitScore} size={34} />
            ) : (
              <span className="size-[34px] shrink-0" aria-hidden />
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{appTitle(app)}</p>
              <p className="truncate text-small text-muted">{appSubtitle(app)}</p>
            </div>
            <time
              className="num hidden w-16 text-right text-small text-muted sm:block"
              dateTime={app.createdAt}
            >
              {shortDate(app.createdAt)}
            </time>
            <StatusMenu
              status={app.status}
              onChange={(status) => {
                setStatus.mutate({ id: app.id, status });
              }}
            />
          </Link>
        </motion.li>
      ))}
    </ul>
  );
}
