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
  // Model reasoning before answering. Off by default: it is slow and billed.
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

export type AiErrorKind = "http" | "network" | "refusal" | "truncated" | "invalid_output";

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
