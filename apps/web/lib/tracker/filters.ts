import type { AppSummary } from "../data/applications";

/** The tracker's filters, as kept in the address bar so reloads and Back keep them. */
export interface Filters {
  q: string;
  platform: string | null;
  fit: "70" | "50" | "none" | null;
  due: boolean;
}

export const NO_FILTERS: Filters = { q: "", platform: null, fit: null, due: false };

export function readFilters(params: URLSearchParams): Filters {
  const fit = params.get("fit");
  return {
    q: params.get("q") ?? "",
    platform: params.get("platform") || null,
    fit: fit === "70" || fit === "50" || fit === "none" ? fit : null,
    due: params.get("due") === "1",
  };
}

/** The filters written back onto the current query, dropping the empty ones. */
export function writeFilters(params: URLSearchParams, f: Filters): URLSearchParams {
  const next = new URLSearchParams(params);
  const set = (key: string, value: string | null) => {
    if (value) next.set(key, value);
    else next.delete(key);
  };
  set("q", f.q.trim() || null);
  set("platform", f.platform);
  set("fit", f.fit);
  set("due", f.due ? "1" : null);
  return next;
}

export const isFiltered = (f: Filters) => Boolean(f.q.trim() || f.platform || f.fit || f.due);

function matchesText(app: AppSummary, query: string): boolean {
  if (!query) return true;
  const hay = [app.title, app.subtitle, app.contact, app.preview].join(" ").toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .every((w) => hay.includes(w));
}

export function applyFilters(apps: AppSummary[], f: Filters, now = new Date()): AppSummary[] {
  const q = f.q.trim();
  return apps.filter((a) => {
    if (!matchesText(a, q)) return false;
    if (f.platform && a.channel !== f.platform) return false;
    if (f.fit === "none" && a.fitScore !== null) return false;
    if ((f.fit === "70" || f.fit === "50") && (a.fitScore ?? -1) < Number(f.fit)) return false;
    // Due: an open reminder whose time has come, on something still waiting for an answer.
    if (
      f.due &&
      !(
        a.nextFollowup &&
        new Date(a.nextFollowup.dueAt) <= now &&
        (a.stage === "sent" || a.stage === "viewed")
      )
    ) {
      return false;
    }
    return true;
  });
}
