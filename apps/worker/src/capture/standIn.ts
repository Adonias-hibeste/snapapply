// A free stand-in for the models, for running the worker locally without spending money.
// Extraction reads only obvious things (first line, "at Company", an email, bullet lines) and
// marks everything as unsure, so the review form asks the user to check it all. Fit matches each
// listed requirement to library lines that contain its words.
import type { AiProvider, StructuredRequest, StructuredResult } from "@applyvue/ai/provider";
import type { JobExtraction } from "@applyvue/core/pipeline/schema";

const unsure = (value: string | null) => ({ value, confidence: value ? 0.4 : 0 });

export function standInExtraction(text: string, images: number): JobExtraction {
  const lines = text
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("Page: "));
  const company =
    /\bat ([A-Z][\w&.-]*(?: [A-Z][\w&.-]*)*)/.exec(text)?.[1] ??
    /([A-Z][\w&.-]*(?: [A-Z][\w&.-]*)*) is hiring/.exec(text)?.[1] ??
    null;
  const email = /[^\s@<>()]+@[^\s@<>()]+\.[a-z]{2,}/i.exec(text)?.[0] ?? null;
  const bullets = lines
    .filter((l) => /^[-*•]\s+/.test(l))
    .map((l) => l.replace(/^[-*•]\s+/, ""))
    .slice(0, 10);
  return {
    input_kind: lines.length || images ? "job_post" : "other",
    message_text: text || null,
    context: null,
    role: unsure(lines[0]?.slice(0, 120) ?? null),
    company: unsure(company),
    contact_name: unsure(null),
    contact_email: unsure(email),
    contact_phone: unsure(null),
    source_url: unsure(null),
    deadline: unsure(null),
    channel: email ? "email" : "form",
    channel_confidence: 0.3,
    requirements: bullets,
    asks: [],
    codes: [],
    // The first short line that names pay with an amount, copied as it is.
    budget_text:
      lines.find(
        (l) =>
          l.length <= 120 &&
          /\d/.test(l) &&
          /([$€£]|\b(usd|eur|gbp|budget|rate|per hour|hourly|\/hr?)\b)/i.test(l),
      ) ?? null,
    first_line_instruction: null,
    screening_questions: lines.filter((l) => l.endsWith("?")).slice(0, 5),
    form_fields: [],
    language: "en",
    unreadable: images ? ["screenshots (the stand-in reader cannot see images)"] : [],
  };
}

/** Matches the post's listed requirements to library lines (P1 ..., F1 ...) by their words. */
export function standInFit(text: string) {
  const library = text
    .split("\n")
    .map((l) => /^([PF]\d+) (.*)$/.exec(l))
    .flatMap((m) => (m?.[1] && m[2] ? [{ id: m[1], text: m[2].toLowerCase() }] : []));
  const listed = /Listed requirements:\n((?:- .*\n?)+)/.exec(text)?.[1] ?? "";
  const requirements = listed
    .split("\n")
    .map((l) => l.replace(/^- /, "").trim())
    .filter(Boolean)
    .slice(0, 12)
    .map((requirement) => {
      const words = requirement.toLowerCase().match(/[a-z0-9+#]{3,}/g) ?? [];
      const hits = library.filter((item) => words.some((w) => item.text.includes(w)));
      return {
        requirement,
        must_have: !/\b(plus|bonus|nice|preferred)\b/i.test(requirement),
        match: hits.length ? ("strong" as const) : ("none" as const),
        proof_ids: hits.slice(0, 2).map((h) => h.id),
      };
    });
  return { requirements, red_flags: [] };
}

/**
 * A plain draft built from the first facts and the first project in the prompt, so drafting
 * can be tried for free. It says only what the library says; the tone is not judged.
 */
export function standInDraft(prompt: string) {
  const proof = /^\[(proof\.[^\]]+)\] ([^:\n]+): ([^(\n]+)/m.exec(prompt);
  const name = /^\[([^\]]+)\] [^:\n]*: Name: (.+)$/m.exec(prompt);
  const body = [
    "Hi,",
    "",
    proof
      ? `I read your post. A related project of mine: ${proof[2]?.trim() ?? ""}, ${proof[3]?.trim().replace(/\.$/, "") ?? ""}.`
      : "I read your post and would like to help.",
    "",
    "Happy to share more on a short call.",
    "",
    name?.[2] ? `Best,\n${name[2].trim()}` : "Best",
  ].join("\n");
  return {
    plan: { proof_ids: [proof?.[1], name?.[1]].filter(Boolean), must_include: [], tone: "plain" },
    subject: "Application",
    body,
    form_answers: [],
    claims: [],
    gaps: [
      "Written by the free stand-in, not a model. Run the worker with --live for a real draft.",
    ],
    fit_score: null,
    fit_reasons: [],
  };
}

/** Answers extraction and fit requests from simple rules; anything else is refused. */
export const standInProvider: AiProvider = {
  generateStructured<T>(request: StructuredRequest<T>): Promise<StructuredResult<T>> {
    if (request.schemaName === "job_fit") {
      return Promise.resolve({
        data: request.schema.parse(standInFit(request.text)),
        model: "stand-in",
        usage: { inputTokens: 0, outputTokens: 0, costUsd: 0 },
        latencyMs: 0,
      });
    }
    if (request.schemaName === "draft") {
      return Promise.resolve({
        data: request.schema.parse(standInDraft(`${request.system}\n${request.text}`)),
        model: "stand-in",
        usage: { inputTokens: 0, outputTokens: 0, costUsd: 0 },
        latencyMs: 0,
      });
    }
    if (request.schemaName === "review") {
      // The stand-in cannot judge claims; it says nothing, and the draft says it was not checked.
      return Promise.resolve({
        data: request.schema.parse({
          unsupported: [],
          language_errors: [],
          instruction_missed: [],
        }),
        model: "stand-in",
        usage: { inputTokens: 0, outputTokens: 0, costUsd: 0 },
        latencyMs: 0,
      });
    }
    if (request.schemaName === "voice_profile") {
      // First and last lines of each sample; the tone is left for the real model.
      const bodies = [...request.text.matchAll(/<sample[^>]*>\n([\s\S]*?)\n<\/sample>/g)].map((m) =>
        (m[1] ?? "").trim().split("\n"),
      );
      return Promise.resolve({
        data: request.schema.parse({
          tone: "Not judged by the stand-in reader.",
          openings: bodies.map((lines) => lines[0]?.split(/[.!?]/)[0] ?? ""),
          sign_offs: bodies.map((lines) => (lines.length > 1 ? (lines.at(-1) ?? "") : "")),
          use_phrases: [],
          avoid_phrases: ["I hope this email finds you well"],
          rules: [],
        }),
        model: "stand-in",
        usage: { inputTokens: 0, outputTokens: 0, costUsd: 0 },
        latencyMs: 0,
      });
    }
    if (request.schemaName !== "job_extraction") {
      return Promise.reject(new Error(`the stand-in only reads jobs, not ${request.schemaName}`));
    }
    // The prompt wraps the post in <post> tags; only the post is read.
    const post = /<post>\n([\s\S]*)\n<\/post>/.exec(request.text)?.[1] ?? "";
    const data = standInExtraction(post, request.images?.length ?? 0);
    return Promise.resolve({
      data: request.schema.parse(data),
      model: "stand-in",
      usage: { inputTokens: 0, outputTokens: 0, costUsd: 0 },
      latencyMs: 0,
    });
  },
};
