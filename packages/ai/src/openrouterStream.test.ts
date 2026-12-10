import { describe, expect, it, vi } from "vitest";
import { buildTextBody, OpenRouterProvider, sseData } from "./openrouter.js";
import { AiError, type TextEvent, type TextRequest } from "./provider.js";

const request: TextRequest = { model: "test/model", system: "sys", text: "hello" };

/** A streamed response whose body arrives in the given pieces (split anywhere). */
const streamed = (pieces: string[]) =>
  new Response(
    new ReadableStream<Uint8Array>({
      start(controller) {
        for (const piece of pieces) controller.enqueue(new TextEncoder().encode(piece));
        controller.close();
      },
    }),
  );
const chunk = (content: string | null, extra: Record<string, unknown> = {}) =>
  `data: ${JSON.stringify({ model: "test/model", choices: [{ delta: { content } }], ...extra })}\n\n`;

async function collect(events: AsyncIterable<TextEvent>) {
  const out: TextEvent[] = [];
  for await (const e of events) out.push(e);
  return out;
}
const provider = (fetchMock: typeof fetch) =>
  new OpenRouterProvider({ apiKey: "key", fetch: fetchMock });

describe("buildTextBody", () => {
  it("streams from zero-retention hosts, quickest first, without reasoning", () => {
    expect(buildTextBody(request)).toMatchObject({
      stream: true,
      provider: { zdr: true, data_collection: "deny", sort: "latency" },
      reasoning: { enabled: false },
      usage: { include: true },
    });
  });
});

describe("sseData", () => {
  it("joins lines split across pieces and skips keep-alive comments", async () => {
    const body = streamed([
      ": OPENROUTER PROCESSING\n\nda",
      'ta: {"a":1}\n',
      "\ndata: [DONE]",
    ]).body;
    const out: string[] = [];
    if (!body) throw new Error("no body");
    for await (const d of sseData(body)) out.push(d);
    expect(out).toEqual(['{"a":1}', "[DONE]"]);
  });
});

describe("streamText", () => {
  it("yields text as it comes, then usage and first-token time", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      streamed([
        chunk("Hel"),
        chunk("lo"),
        chunk(null, {
          choices: [{ delta: {}, finish_reason: "stop" }],
          usage: { prompt_tokens: 12, completion_tokens: 3, cost: 0.0001 },
        }),
        "data: [DONE]\n\n",
      ]),
    );
    const events = await collect(provider(fetchMock).streamText(request));
    expect(events.filter((e) => e.type === "delta").map((e) => e.text)).toEqual(["Hel", "lo"]);
    const done = events.at(-1);
    expect(done).toMatchObject({
      type: "done",
      model: "test/model",
      usage: { inputTokens: 12, outputTokens: 3, costUsd: 0.0001 },
    });
    expect(done?.type === "done" && done.firstTokenMs).not.toBeNull();
  });

  it("fails on an error sent mid-stream and on running out of tokens", async () => {
    const midError = vi
      .fn()
      .mockResolvedValue(streamed([chunk("Hi"), `data: {"error":{"message":"overloaded"}}\n\n`]));
    await expect(collect(provider(midError).streamText(request))).rejects.toThrow(/overloaded/);
    const cut = vi
      .fn()
      .mockResolvedValue(
        streamed([
          chunk("Hi", { choices: [{ delta: { content: "Hi" }, finish_reason: "length" }] }),
        ]),
      );
    await expect(collect(provider(cut).streamText(request))).rejects.toMatchObject({
      kind: "truncated",
    });
  });

  it("reports a stop by the user as cancelled, not as a failure", async () => {
    const controller = new AbortController();
    const fetchMock = vi.fn().mockImplementation(() => {
      controller.abort();
      return Promise.reject(new DOMException("aborted", "AbortError"));
    });
    const error = await collect(
      provider(fetchMock).streamText({ ...request, signal: controller.signal }),
    ).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AiError);
    expect((error as AiError).kind).toBe("cancelled");
  });

  it("does not retry an HTTP error", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("busy", { status: 503 }));
    await expect(collect(provider(fetchMock).streamText(request))).rejects.toMatchObject({
      kind: "http",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
