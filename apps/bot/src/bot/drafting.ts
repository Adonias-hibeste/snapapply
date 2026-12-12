import { InlineKeyboard } from "grammy";
import { USED_UP } from "./planLimit.js";
import type { Logger } from "pino";
import { channelFromNote } from "@applyvue/core/pipeline/channel";
import { buildChecklist } from "@applyvue/core/pipeline/checklist";
import type { DraftKind } from "@applyvue/core/pipeline/channelSpecs";
import { generateDraft, type DraftDeps } from "@applyvue/ai/pipeline/draft";
import type { JobRecord, Repository, StoredDraft } from "@applyvue/core/repository";
import type { Usage } from "@applyvue/ai/provider";
import type { Channel, JobExtraction } from "@applyvue/core/pipeline/schema";
import type { ProfileStore } from "@applyvue/core/profile/store";
import { ACTIONS, draftKeyboard, renderDraft, type Action } from "./draftMessage.js";
import { jobLabel } from "./format.js";
import type { Reply } from "./intake.js";
import { Status } from "./status.js";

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

// A short message is a change to the current draft, not a new request, when it starts like an
// edit, or when it comes right after a draft and does not start like a fresh request.
const EDIT_START =
  /^(please |can you |could you )?(make|add|remove|change|mention|drop|use|shorten|rewrite|rephrase|fix|replace|include|start|end|translate|follow|less|more|shorter|longer|warmer|stop|do not|don'?t|also|say|ask|keep|cut|swap)\b/i;
const NEW_REQUEST =
  /^(i want|i need|i would like|write|draft|compose|message|reply|respond|help me|can you write|please write)\b/i;
const RECENT_MS = 10 * 60 * 1000;
const RECENT_MAX_LENGTH = 120;

export const looksLikeEdit = (text: string, recent: boolean): boolean =>
  EDIT_START.test(text) || (recent && text.length <= RECENT_MAX_LENGTH && !NEW_REQUEST.test(text));

export class Drafting {
  private incoming: string | null = null;
  private activeId: string | null = null;
  private lastDraftAt = 0;

  constructor(private readonly deps: DraftingDeps) {}

  async newJob(
    job: JobExtraction,
    note: string | undefined,
    reply: Reply,
    extraction?: Usage,
    status?: Status,
  ): Promise<void> {
    const record = await this.deps.repo.createJob(job, note);
    this.activeId = record.id;
    if (extraction) await this.cost(record.id, "extract", this.deps.extractModel, extraction);
    await this.draft(record, await this.application(record), reply, status);
  }

  async newGeneral(
    job: JobExtraction,
    request: string,
    reply: Reply,
    extraction?: Usage,
    status?: Status,
  ): Promise<void> {
    const record = await this.deps.repo.createJob(job, request);
    this.activeId = record.id;
    if (extraction) await this.cost(record.id, "extract", this.deps.extractModel, extraction);
    await this.draft(record, { kind: "general", channel: job.channel }, reply, status);
  }

  async recruiterReply(
    job: JobExtraction,
    message: string,
    reply: Reply,
    status = new Status(reply),
  ): Promise<void> {
    const known = await this.deps.repo.recentJobs(5);
    if (known.length > 1) {
      this.incoming = message;
      const keyboard = new InlineKeyboard();
      for (const record of known) {
        keyboard.text(jobLabel(record).slice(0, 60), `p|${record.id}`).row();
      }
      await status.finish("Which job is this reply about?", { keyboard });
      return;
    }
    await this.answer(known[0] ?? (await this.deps.repo.createJob(job)), message, reply, status);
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

  async instruct(text: string, replyTo: number | undefined, reply: Reply): Promise<boolean> {
    const { repo } = this.deps;
    const linked = replyTo ? await repo.jobIdByMessage(replyTo) : undefined;
    const recent = Date.now() - this.lastDraftAt < RECENT_MS;
    if (!linked && !looksLikeEdit(text, recent)) return false;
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

  private async answer(
    record: JobRecord,
    message: string,
    reply: Reply,
    status?: Status,
  ): Promise<void> {
    this.activeId = record.id;
    if (record.status === "sent") {
      await this.deps.repo.updateJob(record.id, { status: "replied", followupDueAt: null });
      await reply(`I marked ${jobLabel(record)} as replied.`);
    }
    const channel = record.drafts.at(-1)?.channel ?? record.job.channel;
    await this.draft(record, { kind: "reply", channel, incoming: message }, reply, status);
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
      this.deps.logger.warn({ err: error }, "could not record model cost");
    }
  }

  private async draft(
    record: JobRecord,
    request: Request,
    reply: Reply,
    status = new Status(reply),
  ): Promise<void> {
    const { store, repo, ai, logger } = this.deps;
    const profile = await store.load();
    if (profile.profile.facts.length === 0) {
      await status.finish("I have no confirmed facts about you yet. Check /profile.");
      return;
    }
    if (repo.useQuota && !(await repo.useQuota("draft"))) {
      await status.finish(USED_UP("drafts"));
      return;
    }
    await status.stage("write");
    const settings = await repo.getSettings();
    const tone = settings.defaultTone === "neutral" ? "" : `Use a ${settings.defaultTone} tone.`;
    const result = await generateDraft(
      {
        ...ai,
        connectionNoteLimit: settings.connectionNoteLimit,
        onCheck: () => status.stage("check"),
      },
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
    this.lastDraftAt = Date.now();
    const stored: StoredDraft = {
      kind: request.kind,
      channel: request.channel,
      content: result.content,
      opening: result.opening,
      incoming: request.incoming,
      instruction: request.instruction,
      unresolved: result.unresolved,
      quality: result.quality,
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

    const messages = renderDraft(stored, {
      job: record.job,
      checklist: buildChecklist(record.job, request.channel, request.kind, profile),
      unresolved: result.unresolved,
      quality: result.quality,
      connectionNoteLimit: settings.connectionNoteLimit,
    });
    // The first message replaces the status, so the chat shows one result and no progress noise.
    for (const [i, message] of messages.entries()) {
      const options = {
        html: true,
        ...(i === messages.length - 1 ? { keyboard: draftKeyboard(record.id, index, stored) } : {}),
      };
      const sent = i === 0 ? await status.finish(message, options) : await reply(message, options);
      if (typeof sent === "number") await repo.linkMessage(sent, record.id);
    }
  }
}
