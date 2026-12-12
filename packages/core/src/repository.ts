import type { DraftKind } from "./pipeline/channelSpecs.js";
import type { DraftContent } from "./pipeline/draftSchema.js";
import type { QualityItem } from "./pipeline/quality.js";
import type { Channel, JobExtraction } from "./pipeline/schema.js";

export const STATUSES = [
  "drafted",
  "sent",
  "replied",
  "interview",
  "offer",
  "rejected",
  "no_reply",
] as const;

export type JobStatus = (typeof STATUSES)[number];

export const ANSWERED: readonly JobStatus[] = ["replied", "interview", "offer", "rejected"];

export interface StoredDraft {
  kind: DraftKind;
  channel: Channel;
  content: DraftContent;
  opening: string;
  incoming?: string | undefined;
  instruction?: string | undefined;
  unresolved?: string[] | undefined;
  quality?: QualityItem[] | undefined;
  createdAt?: Date | undefined;
}

export interface JobRecord {
  id: string;
  job: JobExtraction;
  note?: string | undefined;
  drafts: StoredDraft[];
  status: JobStatus;
  createdAt: Date;
  sentAt: Date | null;
  followupDueAt: Date | null;
  followupPromptedAt: Date | null;
}

export interface JobPatch {
  status?: JobStatus;
  sentAt?: Date;
  followupDueAt?: Date | null;
  followupPromptedAt?: Date | null;
}

export interface Settings {
  followupDays: number;
  connectionNoteLimit: number;
  defaultTone: string;
  timezone: string;
  followupsLastRun: string | null;
}

export const DEFAULT_SETTINGS: Settings = {
  followupDays: 5,
  connectionNoteLimit: 200,
  defaultTone: "neutral",
  timezone: "Africa/Addis_Ababa",
  followupsLastRun: null,
};

export interface StatusEvent {
  jobId: string;
  to: JobStatus;
  at: Date;
}

export interface AiCall {
  jobId: string | null;
  stage: "extract" | "draft";
  model: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
}

export interface Repository {
  createJob(job: JobExtraction, note?: string): Promise<JobRecord>;
  getJob(id: string): Promise<JobRecord | undefined>;
  recentJobs(limit: number): Promise<JobRecord[]>;
  updateJob(id: string, patch: JobPatch): Promise<void>;
  addDraft(jobId: string, draft: StoredDraft): Promise<number>;
  lastOpening(): Promise<string | undefined>;
  linkMessage(messageId: number, jobId: string): Promise<void>;
  jobIdByMessage(messageId: number): Promise<string | undefined>;
  sentJobs(): Promise<JobRecord[]>;
  statusEvents(): Promise<StatusEvent[]>;
  getSettings(): Promise<Settings>;
  updateSettings(patch: Partial<Settings>): Promise<void>;
  recordAiCall(call: AiCall): Promise<void>;
  costSince(since: Date): Promise<number>;
  /**
   * Counts one draft or job read against the workspace's monthly plan limit before the AI runs
   * (M6). False when used up. Only the v1 repository has plans; the others leave it out.
   */
  useQuota?(metric: "draft" | "job_read"): Promise<boolean>;
}
