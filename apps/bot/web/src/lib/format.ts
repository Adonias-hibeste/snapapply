import type { Application } from "./api";

export const CHANNELS: Record<string, string> = {
  linkedin_note: "LinkedIn note",
  linkedin_message: "LinkedIn",
  email: "Email",
  upwork: "Upwork",
  chat: "Chat",
  form: "Form",
};

export function appTitle(app: Pick<Application, "kind" | "contact" | "role" | "company">): string {
  if (app.kind === "message") return app.contact ? `Message for ${app.contact}` : "Message";
  return app.role ?? app.company ?? "Untitled application";
}

export function appSubtitle(app: Pick<Application, "kind" | "company" | "channel">): string {
  return [app.kind === "application" ? app.company : null, CHANNELS[app.channel] ?? app.channel]
    .filter(Boolean)
    .join(" · ");
}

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
  return diff > 0 ? `In ${diff} days` : `${-diff} days ago`;
}

export const percent = (value: number | null) =>
  value === null ? "–" : `${Math.round(value * 100)}%`;
