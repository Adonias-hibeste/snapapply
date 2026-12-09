import { telegram } from "./telegram";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  const initData = telegram()?.initData;
  // Inside Telegram every request carries the signed launch data, so no cookie is needed.
  if (initData) headers.set("authorization", `tma ${initData}`);
  if (init.body) headers.set("content-type", "application/json");

  let res: Response;
  try {
    res = await fetch(`/api${path}`, { ...init, headers, credentials: "same-origin" });
  } catch {
    throw new ApiError(0, "Can't reach SnapApply. Check your connection and try again.");
  }
  const body = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new ApiError(res.status, body.error ?? "Something went wrong. Try again.");
  return body as T;
}

export type Status =
  "drafted" | "sent" | "replied" | "interview" | "offer" | "rejected" | "no_reply";

export interface Application {
  id: string;
  role: string | null;
  company: string | null;
  contact: string | null;
  kind: "application" | "message";
  channel: string;
  status: Status;
  versions: number;
  fitScore: number | null;
  preview: string | null;
  createdAt: string;
  sentAt: string | null;
  followupDueAt: string | null;
}

export type CheckState = "passed" | "fixed" | "failed" | "not run";

export interface Version {
  number: number;
  kind: "application" | "followup" | "reply" | "general";
  channel: string;
  label: string;
  subject: string | null;
  body: string;
  answers: { question: string; answer: string }[];
  gaps: string[];
  unresolved: string[];
  quality: { name: string; state: CheckState }[];
  fitScore: number | null;
  fitReasons: string[];
  instruction: string | null;
  createdAt: string | null;
}

export interface ApplicationDetail extends Omit<Application, "versions"> {
  request: string | null;
  details: {
    email: string | null;
    phone: string | null;
    link: string | null;
    deadline: string | null;
    context: string | null;
    requirements: string[];
    asks: string[];
    codes: { value: string; instruction: string }[];
    questions: string[];
    language: string;
  };
  versions: Version[];
  timeline: { at: string; kind: string; label: string }[];
}

export interface Stats {
  totals: {
    applications: number;
    sent: number;
    replied: number;
    interviews: number;
    offers: number;
    replyRate: number | null;
    interviewRate: number | null;
    drafts: number;
    averageFit: number | null;
    costThisMonth: number;
  };
  perWeek: { week: string; drafted: number; sent: number }[];
  byChannel: {
    channel: string;
    total: number;
    sent: number;
    replied: number;
    replyRate: number | null;
  }[];
}

export interface Evals {
  updated: string;
  model: string;
  note: string;
  endToEnd: {
    posts: number;
    drafted: number;
    medianSeconds: number;
    costUsd: number;
    measures: { name: string; passed: number; total: number }[];
  };
  truthReview: {
    description: string;
    rows: {
      setting: string;
      caught: number;
      claims: number;
      falseAlarms: number;
      trueStatements: number;
    }[];
  };
  extraction: {
    description: string;
    rows: { setting: string; accuracy: number; medianSeconds: number; costPerPost: number }[];
  };
  changes: { observed: string; change: string }[];
}

export interface Settings {
  followupDays: number;
  connectionNoteLimit: number;
  defaultTone: string;
  timezone: string;
}

export const STATUSES: Status[] = [
  "drafted",
  "sent",
  "replied",
  "interview",
  "offer",
  "rejected",
  "no_reply",
];
