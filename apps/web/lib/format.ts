const short = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });
const long = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

export const shortDate = (iso: string) => short.format(new Date(iso));
export const longDate = (iso: string) => long.format(new Date(iso));

const DAY = 24 * 60 * 60 * 1000;

// "Today", "Tomorrow", "In 3 days", "2 days ago", compared by calendar day.
export function relativeDay(iso: string, now = new Date()): string {
  const day = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  const diff = Math.round((day(new Date(iso)) - day(now)) / DAY);
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  if (diff === -1) return "Yesterday";
  return diff > 0 ? `In ${String(diff)} days` : `${String(-diff)} days ago`;
}

export const percent = (value: number | null) =>
  value === null ? "–" : `${String(Math.round(value * 100))}%`;

/** "now", "5 min", "3 h", "2 d", then the date: for feeds where recent matters most. */
export function timeAgo(iso: string, now = new Date()): string {
  const minutes = Math.floor((now.getTime() - new Date(iso).getTime()) / 60_000);
  if (minutes < 1) return "now";
  if (minutes < 60) return `${String(minutes)} min`;
  if (minutes < 24 * 60) return `${String(Math.floor(minutes / 60))} h`;
  if (minutes < 7 * 24 * 60) return `${String(Math.floor(minutes / (24 * 60)))} d`;
  return shortDate(iso);
}
