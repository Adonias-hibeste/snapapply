// A free stand-in for quick edits, so the editor can be built and tested without spending money.
// It does simple rule-based changes and streams them word by word like a model would.
import { capitaliseSentences } from "@applyvue/core/checks/text";
import { AiError, type StreamingProvider, type TextEvent, type TextRequest } from "../provider.js";

const PASSAGE = /<passage>\n([\s\S]*)\n<\/passage>/;

function standInChange(change: string, passage: string): string {
  if (change.startsWith("Make it clearly shorter")) {
    const sentences = passage.match(/[^.!?]+[.!?]*\s*/g) ?? [passage];
    return sentences
      .slice(0, Math.max(1, Math.ceil(sentences.length / 2)))
      .join("")
      .trim();
  }
  if (change.startsWith("Fix grammar") || change.startsWith("Make it clearer")) {
    return capitaliseSentences(passage.replace(/\s+([,.!?])/g, "$1").replace(/ {2,}/g, " "));
  }
  if (change.startsWith("Make it sound more confident")) {
    return passage.replace(/\b(I think|maybe|perhaps|I believe) ?/gi, "");
  }
  return passage;
}

export class StandInEditor implements StreamingProvider {
  constructor(private readonly delayMs = 15) {}

  async *streamText(request: TextRequest): AsyncGenerator<TextEvent> {
    const started = Date.now();
    const change = /^Change: (.*)$/m.exec(request.text)?.[1] ?? "";
    const passage = PASSAGE.exec(request.text)?.[1] ?? "";
    const words = standInChange(change, passage).split(/(?<=\s)/);
    let firstTokenMs: number | null = null;
    for (const word of words) {
      await new Promise((r) => setTimeout(r, this.delayMs));
      if (request.signal?.aborted) throw new AiError("cancelled", "Stopped by the user");
      firstTokenMs ??= Date.now() - started;
      yield { type: "delta", text: word };
    }
    yield {
      type: "done",
      model: "stand-in",
      usage: { inputTokens: 0, outputTokens: 0, costUsd: 0 },
      firstTokenMs,
      latencyMs: Date.now() - started,
    };
  }
}
