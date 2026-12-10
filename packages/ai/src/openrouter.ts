import { z } from "zod";
import {
  AiError,
  type AiProvider,
  type StreamingProvider,
  type StructuredRequest,
  type StructuredResult,
  type TextEvent,
  type TextRequest,
} from "./provider.js";

const URL = "https://openrouter.ai/api/v1/chat/completions";

const responseSchema = z.object({
  model: z.string().optional(),
  choices: z
    .array(
      z.object({
        finish_reason: z.string().nullish(),
        message: z.object({ content: z.string().nullish(), refusal: z.string().nullish() }),
      }),
    )
    .min(1),
  usage: z
    .object({
      prompt_tokens: z.number(),
      completion_tokens: z.number(),
      cost: z.number().nullish(),
    })
    .optional(),
});

export interface OpenRouterOptions {
  apiKey: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
  attempts?: number;
}

export function toStrictJsonSchema(schema: z.ZodType): Record<string, unknown> {
  const json: Record<string, unknown> = { ...z.toJSONSchema(schema) };
  delete json.$schema;
  return json;
}

export function buildRequestBody(request: StructuredRequest<unknown>): Record<string, unknown> {
  const content = [
    { type: "text", text: request.text },
    ...(request.images ?? []).map((image) => ({
      type: "image_url",
      image_url: { url: `data:${image.mediaType};base64,${image.data.toString("base64")}` },
    })),
  ];
  return {
    model: request.model,
    messages: [
      { role: "system", content: request.system },
      { role: "user", content },
    ],
    response_format: {
      type: "json_schema",
      json_schema: {
        name: request.schemaName,
        strict: true,
        schema: toStrictJsonSchema(request.schema),
      },
    },
    max_tokens: request.maxTokens ?? 8000,
    provider: { zdr: true, data_collection: "deny", require_parameters: true, sort: "throughput" },
    ...(request.thinking ? {} : { reasoning: { enabled: false } }),
    usage: { include: true },
  };
}

// One server-sent event from a streamed completion. Errors after the first byte arrive in-band.
const chunkSchema = z.object({
  model: z.string().optional(),
  error: z.object({ message: z.string().optional() }).optional(),
  choices: z
    .array(
      z.object({
        delta: z.object({ content: z.string().nullish() }).optional(),
        finish_reason: z.string().nullish(),
      }),
    )
    .optional(),
  usage: z
    .object({
      prompt_tokens: z.number(),
      completion_tokens: z.number(),
      cost: z.number().nullish(),
    })
    .nullish(),
});

export function buildTextBody(request: TextRequest): Record<string, unknown> {
  return {
    model: request.model,
    messages: [
      { role: "system", content: request.system },
      { role: "user", content: request.text },
    ],
    stream: true,
    max_tokens: request.maxTokens ?? 1500,
    // Same privacy rules as structured calls; among those hosts, the quickest to answer.
    provider: { zdr: true, data_collection: "deny", sort: "latency" },
    ...(request.thinking ? {} : { reasoning: { enabled: false } }),
    usage: { include: true },
  };
}

/** Splits a server-sent event stream into its `data:` payloads. */
export async function* sseData(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const decoder = new TextDecoder();
  let buffer = "";
  for await (const bytes of body as unknown as AsyncIterable<Uint8Array>) {
    buffer += decoder.decode(bytes, { stream: true });
    let end;
    while ((end = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, end).trim();
      buffer = buffer.slice(end + 1);
      // Lines starting with ":" are keep-alive comments.
      if (line.startsWith("data:")) yield line.slice(5).trim();
    }
  }
  const last = buffer.trim();
  if (last.startsWith("data:")) yield last.slice(5).trim();
}

export class OpenRouterProvider implements AiProvider, StreamingProvider {
  constructor(private readonly options: OpenRouterOptions) {}

  async generateStructured<T>(request: StructuredRequest<T>): Promise<StructuredResult<T>> {
    const attempts = this.options.attempts ?? 2;
    let lastError: unknown;
    for (let attempt = 1; attempt <= attempts; attempt++) {
      try {
        return await this.call(request);
      } catch (error) {
        lastError = error;
        if (!(error instanceof AiError) || !error.retryable) throw error;
        if (attempt < attempts) await new Promise((r) => setTimeout(r, 1000 * attempt));
      }
    }
    throw lastError;
  }

  /** No retries: once text has reached the user, starting over would show it twice. */
  async *streamText(request: TextRequest): AsyncGenerator<TextEvent> {
    const started = Date.now();
    const timeout = AbortSignal.timeout(this.options.timeoutMs ?? 30_000);
    const signal = request.signal ? AbortSignal.any([request.signal, timeout]) : timeout;
    const cancelled = () => request.signal?.aborted === true;

    let response: Response;
    try {
      response = await (this.options.fetch ?? fetch)(URL, {
        method: "POST",
        headers: {
          authorization: `Bearer ${this.options.apiKey}`,
          "content-type": "application/json",
        },
        body: JSON.stringify(buildTextBody(request)),
        signal,
      });
    } catch (error) {
      if (cancelled()) throw new AiError("cancelled", "Stopped by the user");
      throw new AiError("network", `OpenRouter request failed: ${String(error)}`, true);
    }
    if (!response.ok || !response.body) {
      const detail = (await response.text()).slice(0, 300);
      const retryable = response.status === 429 || response.status >= 500;
      throw new AiError("http", `OpenRouter ${response.status}: ${detail}`, retryable);
    }

    let firstTokenMs: number | null = null;
    let model = request.model;
    let usage = { inputTokens: 0, outputTokens: 0, costUsd: 0 };
    let finish: string | null = null;
    try {
      for await (const data of sseData(response.body)) {
        if (data === "[DONE]") break;
        let json: unknown;
        try {
          json = JSON.parse(data);
        } catch {
          continue;
        }
        const chunk = chunkSchema.safeParse(json);
        if (!chunk.success) continue;
        if (chunk.data.error) {
          throw new AiError("http", `OpenRouter: ${chunk.data.error.message ?? "stream error"}`);
        }
        if (chunk.data.model) model = chunk.data.model;
        if (chunk.data.usage) {
          usage = {
            inputTokens: chunk.data.usage.prompt_tokens,
            outputTokens: chunk.data.usage.completion_tokens,
            costUsd: chunk.data.usage.cost ?? 0,
          };
        }
        const choice = chunk.data.choices?.[0];
        if (choice?.finish_reason) finish = choice.finish_reason;
        const text = choice?.delta?.content;
        if (text) {
          firstTokenMs ??= Date.now() - started;
          yield { type: "delta", text };
        }
      }
    } catch (error) {
      if (error instanceof AiError) throw error;
      if (cancelled()) throw new AiError("cancelled", "Stopped by the user");
      throw new AiError("network", `OpenRouter stream broke: ${String(error)}`);
    }
    if (finish === "content_filter")
      throw new AiError("refusal", "The model declined this request");
    if (finish === "length") throw new AiError("truncated", "The model ran out of output tokens");
    yield { type: "done", model, usage, firstTokenMs, latencyMs: Date.now() - started };
  }

  private async call<T>(request: StructuredRequest<T>): Promise<StructuredResult<T>> {
    const started = Date.now();
    let response: Response;
    try {
      response = await (this.options.fetch ?? fetch)(URL, {
        method: "POST",
        headers: {
          authorization: `Bearer ${this.options.apiKey}`,
          "content-type": "application/json",
        },
        body: JSON.stringify(buildRequestBody(request)),
        signal: AbortSignal.timeout(this.options.timeoutMs ?? 90_000),
      });
    } catch (error) {
      throw new AiError("network", `OpenRouter request failed: ${String(error)}`, true);
    }

    if (!response.ok) {
      const detail = (await response.text()).slice(0, 300);
      const retryable = response.status === 429 || response.status >= 500;
      throw new AiError("http", `OpenRouter ${response.status}: ${detail}`, retryable);
    }

    const parsed = responseSchema.safeParse(await response.json().catch(() => null));
    if (!parsed.success) {
      throw new AiError("invalid_output", "Unexpected OpenRouter response shape", true);
    }
    const choice = parsed.data.choices[0];
    if (choice?.message.refusal || choice?.finish_reason === "content_filter") {
      throw new AiError("refusal", "The model declined this request");
    }
    if (choice?.finish_reason === "length") {
      throw new AiError("truncated", "The model ran out of output tokens");
    }

    let value: unknown;
    try {
      value = JSON.parse(choice?.message.content ?? "");
    } catch {
      throw new AiError("invalid_output", "The model did not return JSON", true);
    }
    const data = request.schema.safeParse(value);
    if (!data.success) {
      throw new AiError("invalid_output", "The model's JSON did not match the schema", true);
    }

    return {
      data: data.data,
      model: parsed.data.model ?? request.model,
      usage: {
        inputTokens: parsed.data.usage?.prompt_tokens ?? 0,
        outputTokens: parsed.data.usage?.completion_tokens ?? 0,
        costUsd: parsed.data.usage?.cost ?? 0,
      },
      latencyMs: Date.now() - started,
    };
  }
}
