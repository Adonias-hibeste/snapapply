import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { buildRequestBody, OpenRouterProvider } from "./openrouter.js";
import type { StructuredRequest } from "./provider.js";

const request: StructuredRequest<{ name: string }> = {
  model: "test/model",
  system: "sys",
  text: "hello",
  schemaName: "thing",
  schema: z.object({ name: z.string() }),
};

const reply = (content: string, extra: Record<string, unknown> = {}) =>
  new Response(
    JSON.stringify({
      choices: [{ finish_reason: "stop", message: { content }, ...extra }],
      usage: { prompt_tokens: 10, completion_tokens: 5, cost: 0.001 },
    }),
  );

const provider = (fetchMock: typeof fetch) =>
  new OpenRouterProvider({ apiKey: "key", fetch: fetchMock, attempts: 2 });

describe("buildRequestBody", () => {
  it("requires zero-retention hosts and a strict schema", () => {
    expect(buildRequestBody(request)).toMatchObject({
      provider: { zdr: true, data_collection: "deny", require_parameters: true },
      response_format: {
        json_schema: {
          strict: true,
          schema: { type: "object", additionalProperties: false, required: ["name"] },
        },
      },
    });
  });

  it("turns model reasoning off unless asked, and prefers fast hosts", () => {
    expect(buildRequestBody(request)).toMatchObject({
      reasoning: { enabled: false },
      provider: { sort: "throughput" },
    });
    expect(buildRequestBody({ ...request, thinking: true })).not.toHaveProperty("reasoning");
  });

  it("sends images as data URLs", () => {
    const body = buildRequestBody({
      ...request,
      images: [{ mediaType: "image/png", data: Buffer.from("abc") }],
    });
    expect(JSON.stringify(body)).toContain("data:image/png;base64,YWJj");
  });
});

describe("OpenRouterProvider", () => {
  it("returns parsed data with usage and cost", async () => {
    const result = await provider(() => Promise.resolve(reply('{"name":"a"}'))).generateStructured(
      request,
    );
    expect(result.data).toEqual({ name: "a" });
    expect(result.usage).toEqual({ inputTokens: 10, outputTokens: 5, costUsd: 0.001 });
  });

  it("retries once on invalid output", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(reply("not json"))
      .mockResolvedValueOnce(reply('{"name":"b"}'));
    const result = await provider(fetchMock).generateStructured(request);
    expect(result.data.name).toBe("b");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("does not retry a client error", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(new Response("no", { status: 402 }));
    await expect(provider(fetchMock).generateStructured(request)).rejects.toMatchObject({
      kind: "http",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
