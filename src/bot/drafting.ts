import { InlineKeyboard } from "grammy";
import type { Logger } from "pino";
import { channelFromNote } from "../pipeline/channel.js";
import { buildChecklist } from "../pipeline/checklist.js";
import type { DraftKind } from "../pipeline/channelSpecs.js";
import { generateDraft, type DraftDeps } from "../pipeline/draft.js";
import type { Channel, JobExtraction } from "../pipeline/schema.js";
import type { ProfileStore } from "../profile/store.js";
import { ACTIONS, draftKeyboard, renderDraft, type Action } from "./draftMessage.js";
import { jobLabel, type JobBook, type JobRecord, type StoredDraft } from "./jobBook.js";
import type { Reply } from "./intake.js";

export interface DraftingDeps {
  ai: DraftDeps;
  store: ProfileStore;
  book: JobBook;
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

  constructor(private readonly deps: DraftingDeps) {}

  async newJob(job: JobExtraction, note: string | undefined, reply: Reply): Promise<void> {
    const record = this.deps.book.add(job, note);
    await this.draft(record, this.application(record), reply);
  }

  async recruiterReply(job: JobExtraction, message: string, reply: Reply): Promise<void> {
    const { book } = this.deps;
    const known = book.recent();
    if (known.length > 1) {
      this.incoming = message;
      const keyboard = new InlineKeyboard();
      for (const record of known) {
        keyboard.text(jobLabel(record).slice(0, 60), `p|${record.key}`).row();
      }
      await reply("Which job is this reply about?", { keyboard });
      return;
    }
    const record = known[0] ?? book.add(job);
    await this.answer(record, message, reply);
  }

  async pickJob(key: string, reply: Reply): Promise<void> {
    const record = this.deps.book.get(key);
    const message = this.incoming;
    if (!record || !message) {
      await reply("That choice has expired. Send their message again.");
      return;
    }
    this.incoming = null;
    await this.answer(record, message, reply);
  }

  async replyCommand(message: string, reply: Reply): Promise<void> {
    const record = this.deps.book.active;
    if (!message.trim()) {
      await reply("Send /reply followed by their message.");
    } else if (!record) {
      await reply("I have no job to reply about yet. Send the job post first.");
    } else {
      await this.answer(record, message.trim(), reply);
    }
  }

  async button(key: string, index: number, action: string, reply: Reply): Promise<void> {
    const record = this.deps.book.get(key);
    const previous = record?.drafts[index];
    if (!record || !previous || !Object.hasOwn(ACTIONS, action)) {
      await reply("That draft has expired. Send the job post again.");
      return;
    }
    this.deps.book.activate(key);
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

  // Returns false when there is no job the text could be about.
  async instruct(text: string, replyTo: number | undefined, reply: Reply): Promise<boolean> {
    const { book } = this.deps;
    const record = (replyTo ? book.byMessage(replyTo) : undefined) ?? book.active;
    if (!record) return false;
    book.activate(record.key);
    const previous = record.drafts.at(-1);
    if (!previous) {
      await this.draft(record, { ...this.application(record), instruction: text }, reply);
      return true;
    }
    if (FOLLOW_UP.test(text)) {
      await this.draft(
        record,
        { kind: "followup", channel: previous.channel, previous, instruction: text },
        reply,
      );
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

  activeDraft(): StoredDraft | undefined {
    return this.deps.book.active?.drafts.at(-1);
  }

  private application(record: JobRecord): Request {
    return {
      kind: "application",
      channel: record.job.channel,
      previousOpening: this.deps.book.lastOpening,
    };
  }

  private answer(record: JobRecord, message: string, reply: Reply): Promise<void> {
    this.deps.book.activate(record.key);
    const channel = record.drafts.at(-1)?.channel ?? record.job.channel;
    return this.draft(record, { kind: "reply", channel, incoming: message }, reply);
  }

  private async draft(record: JobRecord, request: Request, reply: Reply): Promise<void> {
    const { store, book, ai, logger } = this.deps;
    const profile = await store.load();
    if (profile.profile.facts.length === 0) {
      await reply("I have no confirmed facts about you yet. Check /profile.");
      return;
    }
    await reply("Writing...");
    const result = await generateDraft(ai, {
      job: record.job,
      kind: request.kind,
      channel: request.channel,
      profile,
      note: record.note,
      instruction: request.instruction,
      previous: request.previous?.content,
      previousOpening: request.previousOpening,
      incoming: request.incoming,
    });
    const stored: StoredDraft = {
      kind: request.kind,
      channel: request.channel,
      content: result.content,
      opening: result.opening,
      incoming: request.incoming,
    };
    const index = record.drafts.push(stored) - 1;
    book.lastOpening = result.opening;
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
      ai.connectionNoteLimit,
    );
    for (const [i, message] of messages.entries()) {
      const isLast = i === messages.length - 1;
      const sent = await reply(message, {
        html: true,
        ...(isLast ? { keyboard: draftKeyboard(record.key, index, stored) } : {}),
      });
      if (typeof sent === "number") book.link(sent, record.key);
    }
  }
}
