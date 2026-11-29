import type { Logger } from "pino";
import { AiError, type AiProvider, type ImageInput } from "../ai/provider.js";
import { applyAnswer, questionsFor, type Question } from "../pipeline/clarify.js";
import { extractJob, type ExtractInput } from "../pipeline/extract.js";
import type { JobExtraction } from "../pipeline/schema.js";
import { Collector } from "./collector.js";
import { renderUnderstood } from "./render.js";

export const MIN_POST_LENGTH = 200;
const MAX_IMAGES = 8;

export type Reply = (text: string, options?: { html?: boolean }) => Promise<unknown>;

export interface ImagePart {
  fileId: string;
  mediaType: ImageInput["mediaType"];
  caption: string | undefined;
  reply: Reply;
}

export interface TextPart {
  text: string;
  reply: Reply;
}

export interface IntakeDeps {
  provider: AiProvider;
  model: string;
  download: (fileId: string) => Promise<Buffer>;
  logger: Logger;
  delayMs?: number;
}

export class Intake {
  private pending: { job: JobExtraction; questions: Question[] } | null = null;
  private queue: Promise<void> = Promise.resolve();
  private readonly albums: Collector<ImagePart>;
  private readonly texts: Collector<TextPart>;

  constructor(private readonly deps: IntakeDeps) {
    const delay = deps.delayMs ?? 1500;
    this.albums = new Collector(delay, (parts) => {
      this.enqueue(parts[0]?.reply, () => this.handleImages(parts));
    });
    // Telegram splits long pastes into several messages, so join the ones that arrive together.
    this.texts = new Collector(delay, (parts) => {
      const reply = parts[0]?.reply;
      if (!reply) return;
      this.enqueue(reply, () => this.process({ text: parts.map((p) => p.text).join("\n") }, reply));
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
    // The tail of a split paste can be short.
    this.enqueue(part.reply, () => this.handleShortText(text, part.reply));
  }

  async idle(): Promise<void> {
    this.albums.flushAll();
    this.texts.flushAll();
    await this.queue;
  }

  private enqueue(reply: Reply | undefined, task: () => Promise<unknown>): void {
    this.queue = this.queue.then(async () => {
      try {
        await task();
      } catch (error) {
        const kind = error instanceof AiError ? error.kind : "internal";
        this.deps.logger.error({ err: error, kind }, "intake failed");
        await reply?.(failureMessage(kind)).catch(() => undefined);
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

  private async handleShortText(text: string, reply: Reply): Promise<void> {
    const pending = this.pending;
    const question = pending?.questions[0];
    if (!pending || !question) {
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
      this.pending = { job: answer.job, questions: remaining };
      await reply(remaining[0].prompt);
      return;
    }
    this.pending = null;
    await reply(renderUnderstood(answer.job), { html: true });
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
      await reply("This looks like a reply from a recruiter. I can't draft answers yet.");
      return;
    }
    await reply(renderUnderstood(job), { html: true });

    const questions = questionsFor(job);
    if (questions[0]) {
      this.pending = { job, questions };
      await reply(`${questions[0].prompt}\n(or reply "skip")`);
    }
  }
}

function failureMessage(kind: string): string {
  if (kind === "refusal") return "The model declined to read that. Try pasting the text instead.";
  if (kind === "internal") return "Something went wrong on my side. Try again.";
  return "I couldn't read that just now. Send it again in a moment.";
}
