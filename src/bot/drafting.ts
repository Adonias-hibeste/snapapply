import { InlineKeyboard } from "grammy";
import type { Logger } from "pino";
import { channelFromNote } from "../pipeline/channel.js";
import { buildChecklist } from "../pipeline/checklist.js";
import type { DraftKind } from "../pipeline/channelSpecs.js";
import { generateDraft, type DraftDeps } from "../pipeline/draft.js";
import type { JobRecord, Repository, StoredDraft } from "../db/repository.js";
import type { Usage } from "../ai/provider.js";
import type { Channel, JobExtraction } from "../pipeline/schema.js";
import type { ProfileStore } from "../profile/store.js";
import { ACTIONS, draftKeyboard, renderDraft, type Action } from "./draftMessage.js";
import { jobLabel } from "./format.js";
import type { Reply } from "./intake.js";

export interface DraftingDeps {
  ai: Omit<DraftDeps, "connectionNoteLimit">;
  extractModel: string;
  store: ProfileStore;
  repo: Repository;
  logger: Logger;
}

interface Request {
  kind: DraftKind;
  channel: Channel;
  instruction?: string | undefined;
  previous?: StoredDraft | undefined;
  previousOpening?: string | undefined;
  incoming?: string | undefined;
}

const CHANNEL_REQUEST = /^(please )?(make (it|this) |as |send (it )?as |turn (it|this) into )/i;
const FOLLOW_UP = /^follow[- ]?up\b/i;

export class Drafting {
  private incoming: string | null = null;
  private activeId: string | null = null;

  constructor(private readonly deps: DraftingDeps) {}

  async newJob(
    job: JobExtraction,
    note: string | undefined,
    reply: Reply,
    extraction?: Usage,
  ): Promise<void> {
    const record = await this.deps.repo.createJob(job, note);
    this.activeId = record.id;
    if (extraction) await this.cost(record.id, "extract", this.deps.extractModel, extraction);
    await this.draft(record, await this.application(record), reply);
  }

  async recruiterReply(job: JobExtraction, message: string, reply: Reply): Promise<void> {
    const known = await this.deps.repo.recentJobs(5);
    if (known.length > 1) {
      this.incoming = message;
      const keyboard = new InlineKeyboard();
      for (const record of known) {
        keyboard.text(jobLabel(record).slice(0, 60), `p|${record.id}`).row();
      }
      await reply("Which job is this reply about?", { keyboard });
      return;
    }
    await this.answer(known[0] ?? (await this.deps.repo.createJob(job)), message, reply);
  }

  async pickJob(id: string, reply: Reply): Promise<void> {
    const record = await this.deps.repo.getJob(id);
    const message = this.incoming;
    if (!record || !message) {
      await reply("That choice has expired. Send their message again.");
      return;
    }
    this.incoming = null;
    await this.answer(record, message, reply);
  }

  async replyCommand(message: string, reply: Reply): Promise<void> {
    const record = await this.active();
    if (!message.trim()) {
      await reply("Send /reply followed by their message.");
    } else if (!record) {
      await reply("I have no job to reply about yet. Send the job post first.");
    } else {
      await this.answer(record, message.trim(), reply);
    }
  }

  async button(id: string, index: number, action: string, reply: Reply): Promise<void> {
    const record = await this.deps.repo.getJob(id);
    const previous = record?.drafts[index];
    if (!record || !previous || !Object.hasOwn(ACTIONS, action)) {
      await reply("That draft has expired. Send the job post again.");
      return;
    }
    this.activeId = id;
    const base = { kind: previous.kind, channel: previous.channel, incoming: previous.incoming };
    if (action === "regen") {
      await this.draft(record, { ...base, previousOpening: previous.opening }, reply);
      return;
    }
    const channel =
      action === "email" ? "email" : action === "linkedin" ? "linkedin_message" : base.channel;
    await this.draft(
      record,
      { ...base, channel, previous, instruction: ACTIONS[action as Action] },
      reply,
    );
  }

  async followUp(id: string, reply: Reply, instruction?: string): Promise<void> {
    const record = await this.deps.repo.getJob(id);
    const previous = record?.drafts.at(-1);
    if (!record || !previous) {
      await reply("I have no draft to follow up on for that job.");
      return;
    }
    this.activeId = id;
    await this.draft(
      record,
      { kind: "followup", channel: previous.channel, previous, instruction },
      reply,
    );
  }

  // Returns false when there is no job the text could be about.
  async instruct(text: string, replyTo: number | undefined, reply: Reply): Promise<boolean> {
    const { repo } = this.deps;
    const linked = replyTo ? await repo.jobIdByMessage(replyTo) : undefined;
    const record = (linked ? await repo.getJob(linked) : undefined) ?? (await this.active());
    if (!record) return false;
    this.activeId = record.id;
    const previous = record.drafts.at(-1);
    if (!previous) {
      await this.draft(record, { ...(await this.application(record)), instruction: text }, reply);
      return true;
    }
    if (FOLLOW_UP.test(text)) {
      await this.followUp(record.id, reply, text);
      return true;
    }
    const switched = CHANNEL_REQUEST.test(text) ? channelFromNote(text) : null;
    await this.draft(
      record,
      {
        kind: previous.kind,
        channel: switched ?? previous.channel,
        incoming: previous.incoming,
        previous,
        instruction: text,
      },
      reply,
    );
    return true;
  }

  async activeDraft(): Promise<StoredDraft | undefined> {
    return (await this.active())?.drafts.at(-1);
  }

  // After a restart the newest job is the one being worked on.
  private async active(): Promise<JobRecord | undefined> {
    const known = this.activeId ? await this.deps.repo.getJob(this.activeId) : undefined;
    return known ?? (await this.deps.repo.recentJobs(1))[0];
  }

  private async application(record: JobRecord): Promise<Request> {
    return {
      kind: "application",
      channel: record.job.channel,
      previousOpening: await this.deps.repo.lastOpening(),
    };
  }

  private async answer(record: JobRecord, message: string, reply: Reply): Promise<void> {
    this.activeId = record.id;
    if (record.status === "sent") {
      await this.deps.repo.updateJob(record.id, { status: "replied", followupDueAt: null });
      await reply(`I marked ${jobLabel(record)} as replied.`);
    }
    const channel = record.drafts.at(-1)?.channel ?? record.job.channel;
    await this.draft(record, { kind: "reply", channel, incoming: message }, reply);
  }

  private async cost(
    jobId: string,
    stage: "extract" | "draft",
    model: string,
    usage: Usage,
  ): Promise<void> {
    try {
      await this.deps.repo.recordAiCall({ jobId, stage, model, ...usage });
    } catch (error) {
      // A missing cost row is not worth losing a draft over.
      this.deps.logger.warn({ err: error }, "could not record model cost");
    }
  }

  private async draft(record: JobRecord, request: Request, reply: Reply): Promise<void> {
    const { store, repo, ai, logger } = this.deps;
    const profile = await store.load();
    if (profile.profile.facts.length === 0) {
      await reply("I have no confirmed facts about you yet. Check /profile.");
      return;
    }
    await reply("Writing...");
    const settings = await repo.getSettings();
    const tone = settings.defaultTone === "neutral" ? "" : `Use a ${settings.defaultTone} tone.`;
    const result = await generateDraft(
      { ...ai, connectionNoteLimit: settings.connectionNoteLimit },
      {
        job: record.job,
        kind: request.kind,
        channel: request.channel,
        profile,
        note: [record.note, tone].filter(Boolean).join("\n") || undefined,
        instruction: request.instruction,
        previous: request.previous?.content,
        previousOpening: request.previousOpening,
        incoming: request.incoming,
      },
    );
    const stored: StoredDraft = {
      kind: request.kind,
      channel: request.channel,
      content: result.content,
      opening: result.opening,
      incoming: request.incoming,
      instruction: request.instruction,
      unresolved: result.unresolved,
    };
    const index = await repo.addDraft(record.id, stored);
    await this.cost(record.id, "draft", ai.draftModel, result.usage);
    logger.info(
      {
        ...result.usage,
        rounds: result.rounds,
        unresolved: result.unresolved.length,
        kind: request.kind,
        channel: request.channel,
      },
      "drafted",
    );

    const messages = renderDraft(
      stored,
      buildChecklist(record.job, request.channel, request.kind, profile),
      result.unresolved,
      settings.connectionNoteLimit,
    );
    for (const [i, message] of messages.entries()) {
      const isLast = i === messages.length - 1;
      const sent = await reply(message, {
        html: true,
        ...(isLast ? { keyboard: draftKeyboard(record.id, index, stored) } : {}),
      });
      if (typeof sent === "number") await repo.linkMessage(sent, record.id);
    }
  }
}
