import type { JobRecord, JobStatus } from "@applyvue/core/repository";

export const STATUS_LABELS: Record<JobStatus, string> = {
  drafted: "Drafted",
  sent: "Sent",
  replied: "Replied",
  interview: "Interview",
  offer: "Offer",
  rejected: "Rejected",
  no_reply: "No reply",
};

export const jobLabel = ({ job }: JobRecord): string =>
  [job.company.value, job.role.value].filter(Boolean).join(" · ") ||
  job.contact_name.value ||
  "Unnamed job";

export const shortDate = (date: Date, timeZone: string): string =>
  new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone }).format(date);

export const DAY_MS = 24 * 60 * 60 * 1000;
