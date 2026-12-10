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
