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
  createdAt: string;
  sentAt: string | null;
  followupDueAt: string | null;
}
