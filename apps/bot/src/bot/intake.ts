import type { Logger } from "pino";
import { USED_UP } from "./planLimit.js";
import { InlineKeyboard } from "grammy";
import { AiError, type AiProvider, type ImageInput, type Usage } from "@applyvue/ai/provider";
import { applyAnswer, questionsFor, type Question } from "@applyvue/ai/pipeline/clarify";
import { extractJob, type ExtractInput } from "@applyvue/ai/pipeline/extract";
import type { JobExtraction } from "@applyvue/core/pipeline/schema";
import { Collector } from "./collector.js";
import { renderGeneral, renderUnderstood } from "./render.js";
import { Status } from "./status.js";

export const MIN_POST_LENGTH = 200;
const MAX_IMAGES = 8;

export interface ReplyOptions {
  html?: boolean;
  keyboard?: InlineKeyboard;
}

// Sends a message and resolves to its id. `edit` changes a message already sent, when the chat allows it.
export type Reply = ((text: string, options?: ReplyOptions) => Promise<unknown>) & {
  edit?: (messageId: number, text: string, options?: ReplyOptions) => Promise<unknown>;
};

export interface Followups {
  newJob(
    job: JobExtraction,
    note: string | undefined,
    reply: Reply,
    extraction?: Usage,
    status?: Status,
  ): Promise<void>;
  newGeneral(
    job: JobExtraction,
    request: string,
    reply: Reply,
    extraction?: Usage,
    status?: Status,
  ): Promise<void>;
  recruiterReply(job: JobExtraction, message: string, reply: Reply, status?: Status): Promise<void>;
  instruct(text: string, replyTo: number | undefined, reply: Reply): Promise<boolean>;
}

export interface ImagePart {
  fileId: string;
  mediaType: ImageInput["mediaType"];
  caption: string | undefined;
  reply: Reply;
}

export interface TextPart {
  text: string;
  reply: Reply;
  replyTo?: number | undefined;
}

export interface IntakeDeps {
  provider: AiProvider;
  model: string;
  download: (fileId: string) => Promise<Buffer>;
  next: Followups;
  logger: Logger;
  delayMs?: number;
  /** Counts a job read against the plan (M6); false when this month's reads are used up. */
  quota?: () => Promise<boolean>;
}

export class Intake {
  private pending: {
    job: JobExtraction;
    questions: Question[];
    note?: string | undefined;
    usage: Usage;
  } | null = null;
  private queue: Promise<void> = Promise.resolve();
  private failed: (() => Promise<unknown>) | null = null;
  private readonly albums: Collector<ImagePart>;
  private readonly texts: Collector<TextPart>;

  constructor(private readonly deps: IntakeDeps) {
    const delay = deps.delayMs ?? 1500;
    this.albums = new Collector(delay, (parts) => {
      this.run(parts[0]?.reply, () => this.handleImages(parts));
    });
    this.texts = new Collector(delay, (parts) => {
      const reply = parts[0]?.reply;
      if (!reply) return;
      this.run(reply, () => this.process({ text: parts.map((p) => p.text).join("\n") }, reply));
    });
  }

  addImage(groupId: string, part: ImagePart): void {
    this.albums.add(groupId, part);
  }

  addText(part: TextPart): void {
    const text = part.text.trim();
    if (text.length >= MIN_POST_LENGTH) {
      this.texts.add("text", { ...part, text });
      return;
    }
    this.run(part.reply, () => this.handleShortText(text, part));
  }

  async idle(): Promise<void> {
    this.albums.flushAll();
    this.texts.flushAll();
    await this.queue;
  }

  run(reply: Reply | undefined, task: () => Promise<unknown>): void {
    this.queue = this.queue.then(async () => {
      try {
        await task();
      } catch (error) {
        const kind = error instanceof AiError ? error.kind : "internal";
        this.deps.logger.error({ err: error, kind }, "intake failed");
        this.failed = task;
        await reply?.(failureMessage(kind, error), {
          keyboard: new InlineKeyboard().text("Retry", "r|last"),
        }).catch(() => undefined);
      }
    });
  }

  // Runs the last task that failed again, for the Retry button.
  retry(reply: Reply): void {
    const task = this.failed;
    this.failed = null;
    if (!task) {
      this.run(reply, () => reply("There is nothing to retry. Send the post or request again."));
      return;
    }
    this.run(reply, task);
  }

  private async handleImages(parts: ImagePart[]): Promise<void> {
    const reply = parts[0]?.reply;
    if (!reply) return;
    if (parts.length > MAX_IMAGES) {
      await reply(`That's more than ${MAX_IMAGES} screenshots. Send up to ${MAX_IMAGES} at once.`);
      return;
    }
    const images = await Promise.all(
      parts.map(async (p) => ({
        mediaType: p.mediaType,
        data: await this.deps.download(p.fileId),
      })),
    );
    const note = parts
      .map((p) => p.caption)
      .filter(Boolean)
      .join("\n");
    await this.process({ images, ...(note ? { note } : {}) }, reply);
  }

  private async handleShortText(text: string, { reply, replyTo }: TextPart): Promise<void> {
    const pending = this.pending;
    const question = pending?.questions[0];
    if (!pending || !question) {
      if (await this.deps.next.instruct(text, replyTo, reply)) return;
      await this.process({ text }, reply);
      return;
    }
    const answer = applyAnswer(pending.job, question, text);
    if (!answer.ok) {
      await reply(answer.retry);
      return;
    }
    const remaining = pending.questions.slice(1);
    if (remaining[0]) {
      this.pending = { ...pending, job: answer.job, questions: remaining };
      await reply(remaining[0].prompt);
      return;
    }
    this.pending = null;
    await this.deliver(answer.job, pending.note, reply, pending.usage);
  }

  // Drafts a job application or a general message. The result card shows what was understood.
  private async deliver(
    job: JobExtraction,
    note: string | undefined,
    reply: Reply,
    usage: Usage,
    status = new Status(reply),
  ): Promise<void> {
    await status.stage("match");
    if (job.input_kind === "general") {
      await this.deps.next.newGeneral(job, note ?? "", reply, usage, status);
      return;
    }
    await this.deps.next.newJob(job, note, reply, usage, status);
  }

  private async process(input: ExtractInput, reply: Reply): Promise<void> {
    this.pending = null;
    const status = new Status(reply);
    const isRequest = Boolean(input.text && input.text.length < MIN_POST_LENGTH);
    if (this.deps.quota && !(await this.deps.quota())) {
      await status.finish(USED_UP("job reads"));
      return;
    }
    await status.stage(isRequest ? "request" : "read");
    const result = await extractJob(this.deps.provider, this.deps.model, input);
    // A screenshot of anything with a caption is a request for a message, whatever it shows.
    const job: JobExtraction =
      result.data.input_kind === "other" && input.note
        ? { ...result.data, input_kind: "general" }
        : result.data;
    this.deps.logger.info(
      {
        model: result.model,
        ...result.usage,
        latencyMs: result.latencyMs,
        images: input.images?.length ?? 0,
        kind: job.input_kind,
        channel: job.channel,
      },
      "extracted",
    );

    if (job.input_kind === "other") {
      await status.finish(
        'I couldn\'t find a job post or a request in that. Tell me what you want to write, for example "a short message to this person asking about work". With a screenshot, put it in the caption.',
      );
      return;
    }
    if (job.input_kind === "recruiter_reply") {
      const message = input.text ?? job.message_text;
      if (!message) {
        await status.finish("I couldn't read their message. Paste it after /reply.");
        return;
      }
      await this.deps.next.recruiterReply(job, message, reply, status);
      return;
    }
    // For a general request the owner's own words are the request.
    const note = job.input_kind === "general" ? (input.note ?? input.text) : input.note;
    const questions = questionsFor(job);
    if (questions[0]) {
      await status.finish(
        job.input_kind === "general" ? renderGeneral(job) : renderUnderstood(job),
        { html: true },
      );
      this.pending = { job, questions, note, usage: result.usage };
      await reply(`${questions[0].prompt}\n(or reply "skip")`);
      return;
    }
    await this.deliver(job, note, reply, result.usage, status);
  }
}

const REASON_LENGTH = 160;

// Only the owner can use the bot, so the real reason is shown to make failures diagnosable.
function reason(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  return text.replace(/\s+/g, " ").slice(0, REASON_LENGTH);
}

function failureMessage(kind: string, error: unknown): string {
  if (kind === "refusal") {
    return "The model wouldn't read that. Try pasting the text instead, or tap Retry.";
  }
  if (kind === "internal") {
    return `Something went wrong on my side. Tap Retry, or send it again.\n(${reason(error)})`;
  }
  return `The AI service didn't answer properly. Nothing is lost, tap Retry in a moment.\n(${kind}: ${reason(error)})`;
}
