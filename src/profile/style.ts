import { CHANNELS, type Channel } from "../pipeline/schema.js";
import { bullets, section, stripComments } from "./markdown.js";

export const SAMPLE_CHANNELS = [...CHANNELS, "followup", "reply"] as const;
export type SampleChannel = Channel | "followup" | "reply";

export interface Sample {
  channel: SampleChannel | null;
  text: string;
}

export interface Style {
  rules: string[];
  samples: Sample[];
  guide: string;
}

export const isSampleChannel = (value: string): value is SampleChannel =>
  (SAMPLE_CHANNELS as readonly string[]).includes(value);

export function parseStyle(markdown: string): Style {
  const clean = stripComments(markdown);
  const samples: Sample[] = [];
  for (const block of section(clean, "Samples").split(/^### /m).slice(1)) {
    const text = /^```[^\n]*\n([\s\S]*?)\n```/m.exec(block)?.[1]?.trim();
    if (!text) continue;
    const channel = /^- channel:\s*(\S+)/m.exec(block)?.[1] ?? "";
    samples.push({ channel: isSampleChannel(channel) ? channel : null, text });
  }
  const guide = section(clean, "Style guide").trim();
  return {
    rules: bullets(section(clean, "My rules")),
    samples,
    guide: guide.includes("(generated)") ? "" : guide,
  };
}

function replaceSection(markdown: string, title: string, body: string): string {
  const lines = markdown.split("\n");
  const start = lines.findIndex((line) => line.trim() === `## ${title}`);
  if (start === -1) return `${markdown.trimEnd()}\n\n## ${title}\n\n${body}\n`;
  const after = lines.slice(start + 1);
  const next = after.findIndex((line) => line.startsWith("## "));
  const tail = next === -1 ? [] : after.slice(next);
  return `${[...lines.slice(0, start + 1), "", body, "", ...tail].join("\n").trimEnd()}\n`;
}

export function addSample(markdown: string, sample: Sample): string {
  const count = parseStyle(markdown).samples.length + 1;
  // A sample containing its own code fence would end the block early.
  const text = sample.text.trim().replaceAll("```", "'''");
  const block = [
    `### sample-${String(count).padStart(2, "0")}`,
    ...(sample.channel ? [`- channel: ${sample.channel}`] : []),
    "",
    "```",
    text,
    "```",
  ].join("\n");
  const existing = section(markdown, "Samples").trim();
  return replaceSection(markdown, "Samples", existing ? `${existing}\n\n${block}` : block);
}

export function setGuide(markdown: string, guide: string): string {
  return replaceSection(markdown, "Style guide", guide.trim());
}
