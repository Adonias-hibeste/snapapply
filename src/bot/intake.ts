import type { Logger } from "pino";
import type { InlineKeyboard } from "grammy";
import { AiError, type AiProvider, type ImageInput, type Usage } from "../ai/provider.js";
import { applyAnswer, questionsFor, type Question } from "../pipeline/clarify.js";
import { extractJob, type ExtractInput } from "../pipeline/extract.js";
import type { JobExtraction } from "../pipeline/schema.js";
import { Collector } from "./collector.js";
import { renderUnderstood } from "./render.js";

export const MIN_POST_LENGTH = 200;
const MAX_IMAGES = 8;

export type Reply = (
  text: string,
  options?: { html?: boolean; keyboard?: InlineKeyboard },
) => Promise<unknown>;

export interface Followups {
  newJob(
    job: JobExtraction,
    note: string | undefined,
    reply: Reply,
    extraction?: Usage,
  ): Promise<void>;
  recruiterReply(job: JobExtraction, message: string, reply: Reply): Promise<void>;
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
}

export class Intake {
  private pending: {
    job: JobExtraction;
    questions: Question[];
    note?: string | undefined;
    usage: Usage;
  } | null = null;
  private queue: Promise<void> = Promise.resolve();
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
        await reply?.(failureMessage(kind, error)).catch(() => undefined);
      }
    });
  }

  private async handleImages(parts: ImagePart[]): Promise<void> {
    const reply = parts[0]?.reply;
    if (!reply) return;
    if (parts.length > MAX_IMAGES) {
      await reply(`That's more than ${MAX_IMAGES} screenshots. Send fewer and I'll read them.`);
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
      await reply("Send a screenshot of the job post, or paste its full text.");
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
    await reply(renderUnderstood(answer.job), { html: true });
    await this.deps.next.newJob(answer.job, pending.note, reply, pending.usage);
  }

  private async process(input: ExtractInput, reply: Reply): Promise<void> {
    this.pending = null;
    await reply("Reading the post...");
    const result = await extractJob(this.deps.provider, this.deps.model, input);
    const job = result.data;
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
      await reply("That doesn't look like a job post.");
      return;
    }
    if (job.input_kind === "recruiter_reply") {
      const message = input.text ?? job.message_text;
      if (!message) {
        await reply("I couldn't read their message. Paste it after /reply.");
        return;
      }
      await this.deps.next.recruiterReply(job, message, reply);
      return;
    }
    await reply(renderUnderstood(job), { html: true });

    const questions = questionsFor(job);
    if (questions[0]) {
      this.pending = { job, questions, note: input.note, usage: result.usage };
      await reply(`${questions[0].prompt}\n(or reply "skip")`);
      return;
    }
    await this.deps.next.newJob(job, input.note, reply, result.usage);
  }
}

const REASON_LENGTH = 160;

// Only the owner can use the bot, so the real reason is shown to make failures diagnosable.
function reason(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  return text.replace(/\s+/g, " ").slice(0, REASON_LENGTH);
}

function failureMessage(kind: string, error: unknown): string {
  if (kind === "refusal") return "The model declined to read that. Try pasting the text instead.";
  if (kind === "internal") return `Something went wrong on my side. Try again.\n(${reason(error)})`;
  return `I couldn't read that just now. Send it again in a moment.\n(${kind}: ${reason(error)})`;
}
