import type { z } from "zod";

export interface ImageInput {
  mediaType: "image/jpeg" | "image/png" | "image/webp";
  data: Buffer;
}

export interface StructuredRequest<T> {
  model: string;
  system: string;
  text: string;
  images?: ImageInput[];
  schemaName: string;
  schema: z.ZodType<T>;
  maxTokens?: number;
  thinking?: boolean;
}

export interface Usage {
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
}

export interface StructuredResult<T> {
  data: T;
  model: string;
  usage: Usage;
  latencyMs: number;
}

export interface AiProvider {
  generateStructured<T>(request: StructuredRequest<T>): Promise<StructuredResult<T>>;
}

/** Plain text, streamed as it is written: used where people wait on the answer. */
export interface TextRequest {
  model: string;
  system: string;
  text: string;
  maxTokens?: number;
  thinking?: boolean;
  /** Stops the request, for example when the user presses Esc. */
  signal?: AbortSignal;
}

export type TextEvent =
  | { type: "delta"; text: string }
  | {
      type: "done";
      model: string;
      usage: Usage;
      /** From sending the request to the first piece of text; null when none came. */
      firstTokenMs: number | null;
      latencyMs: number;
    };

export interface StreamingProvider {
  streamText(request: TextRequest): AsyncIterable<TextEvent>;
}

export type AiErrorKind =
  "http" | "network" | "refusal" | "truncated" | "invalid_output" | "cancelled";

export class AiError extends Error {
  constructor(
    readonly kind: AiErrorKind,
    message: string,
    readonly retryable = false,
  ) {
    super(message);
    this.name = "AiError";
  }
}
