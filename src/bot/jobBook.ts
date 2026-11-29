import type { DraftKind } from "../pipeline/channelSpecs.js";
import type { DraftContent } from "../pipeline/draftSchema.js";
import type { Channel, JobExtraction } from "../pipeline/schema.js";

export interface StoredDraft {
  kind: DraftKind;
  channel: Channel;
  content: DraftContent;
  opening: string;
  incoming?: string | undefined;
}

export interface JobRecord {
  key: string;
  job: JobExtraction;
  note?: string | undefined;
  drafts: StoredDraft[];
}

const MAX_JOBS = 50;

// In memory for now: restarting the bot forgets jobs until the database is connected.
export class JobBook {
  private readonly jobs = new Map<string, JobRecord>();
  private readonly messages = new Map<number, string>();
  private activeKey: string | null = null;
  private counter = 0;
  // Old buttons in the chat must not point at a different job after a restart.
  private readonly prefix = Date.now().toString(36);
  lastOpening: string | undefined;

  add(job: JobExtraction, note?: string): JobRecord {
    const record: JobRecord = { key: `${this.prefix}-${++this.counter}`, job, note, drafts: [] };
    this.jobs.set(record.key, record);
    this.activeKey = record.key;
    const oldest = this.jobs.keys().next().value;
    if (this.jobs.size > MAX_JOBS && oldest) this.jobs.delete(oldest);
    return record;
  }

  get(key: string): JobRecord | undefined {
    return this.jobs.get(key);
  }

  get active(): JobRecord | undefined {
    return this.activeKey ? this.jobs.get(this.activeKey) : undefined;
  }

  activate(key: string): void {
    if (this.jobs.has(key)) this.activeKey = key;
  }

  recent(limit = 5): JobRecord[] {
    return [...this.jobs.values()].slice(-limit).reverse();
  }

  link(messageId: number, key: string): void {
    this.messages.set(messageId, key);
  }

  byMessage(messageId: number): JobRecord | undefined {
    const key = this.messages.get(messageId);
    return key ? this.jobs.get(key) : undefined;
  }
}

export const jobLabel = ({ job }: JobRecord): string =>
  [job.company.value, job.role.value].filter(Boolean).join(" · ") || "Unnamed job";
