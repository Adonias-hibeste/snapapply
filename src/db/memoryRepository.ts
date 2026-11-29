import { randomUUID } from "node:crypto";
import type { JobExtraction } from "../pipeline/schema.js";
import {
  DEFAULT_SETTINGS,
  type AiCall,
  type JobPatch,
  type JobRecord,
  type Repository,
  type Settings,
  type StatusEvent,
  type StoredDraft,
} from "./repository.js";

// Used by tests and when no database is configured. A restart forgets everything.
export class MemoryRepository implements Repository {
  private readonly jobs = new Map<string, JobRecord>();
  private readonly messages = new Map<number, string>();
  private readonly events: StatusEvent[] = [];
  private readonly calls: (AiCall & { at: Date })[] = [];
  private settings: Settings = { ...DEFAULT_SETTINGS };
  private opening: string | undefined;

  constructor(private readonly now: () => Date = () => new Date()) {}

  createJob(job: JobExtraction, note?: string): Promise<JobRecord> {
    const record: JobRecord = {
      id: randomUUID(),
      job,
      note,
      drafts: [],
      status: "drafted",
      createdAt: this.now(),
      sentAt: null,
      followupDueAt: null,
      followupPromptedAt: null,
    };
    this.jobs.set(record.id, record);
    return Promise.resolve(record);
  }

  getJob(id: string): Promise<JobRecord | undefined> {
    return Promise.resolve(this.jobs.get(id));
  }

  recentJobs(limit: number): Promise<JobRecord[]> {
    return Promise.resolve([...this.jobs.values()].reverse().slice(0, limit));
  }

  updateJob(id: string, patch: JobPatch): Promise<void> {
    const record = this.jobs.get(id);
    if (record) {
      if (patch.status && patch.status !== record.status) {
        this.events.push({ jobId: id, to: patch.status, at: this.now() });
      }
      Object.assign(record, patch);
    }
    return Promise.resolve();
  }

  addDraft(jobId: string, draft: StoredDraft): Promise<number> {
    const record = this.jobs.get(jobId);
    if (!record) return Promise.reject(new Error("Unknown job"));
    this.opening = draft.opening;
    return Promise.resolve(record.drafts.push(draft) - 1);
  }

  lastOpening(): Promise<string | undefined> {
    return Promise.resolve(this.opening);
  }

  linkMessage(messageId: number, jobId: string): Promise<void> {
    this.messages.set(messageId, jobId);
    return Promise.resolve();
  }

  jobIdByMessage(messageId: number): Promise<string | undefined> {
    return Promise.resolve(this.messages.get(messageId));
  }

  sentJobs(): Promise<JobRecord[]> {
    return Promise.resolve([...this.jobs.values()].filter((j) => j.status === "sent"));
  }

  statusEvents(): Promise<StatusEvent[]> {
    return Promise.resolve([...this.events]);
  }

  getSettings(): Promise<Settings> {
    return Promise.resolve({ ...this.settings });
  }

  updateSettings(patch: Partial<Settings>): Promise<void> {
    this.settings = { ...this.settings, ...patch };
    return Promise.resolve();
  }

  recordAiCall(call: AiCall): Promise<void> {
    this.calls.push({ ...call, at: this.now() });
    return Promise.resolve();
  }

  costSince(since: Date): Promise<number> {
    return Promise.resolve(
      this.calls.filter((c) => c.at >= since).reduce((sum, c) => sum + c.costUsd, 0),
    );
  }
}
