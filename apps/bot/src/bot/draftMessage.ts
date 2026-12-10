import { InlineKeyboard } from "grammy";
import { channelSpec } from "@applyvue/core/pipeline/channelSpecs";
import type { StoredDraft } from "@applyvue/core/repository";
import type { QualityItem } from "@applyvue/core/pipeline/quality";
import type { JobExtraction } from "@applyvue/core/pipeline/schema";
import { escapeHtml } from "./render.js";

const MAX_MESSAGE = 4000;
const COPY_LIMIT = 256;

export const ACTIONS = {
  shorter: "Make it noticeably shorter.",
  warmer: "Make it a little warmer and friendlier without adding any claim.",
  formal: "Make it more formal.",
  confident: "Make it more confident without adding any claim or bigger words.",
  email: "Rewrite it as an email application.",
  linkedin: "Rewrite it as a LinkedIn message.",
  regen: "",
} as const;

export type Action = keyof typeof ACTIONS;

export function draftKeyboard(jobKey: string, index: number, draft: StoredDraft): InlineKeyboard {
  const data = (action: Action) => `d|${jobKey}|${index}|${action}`;
  const keyboard = new InlineKeyboard()
    .text("Shorter", data("shorter"))
    .text("Warmer", data("warmer"))
    .row()
    .text("More formal", data("formal"))
    .text("More confident", data("confident"))
    .row();
  if (draft.kind === "application") {
    keyboard.text("Email version", data("email")).text("LinkedIn version", data("linkedin")).row();
  }
  keyboard.text("Regenerate", data("regen"));
  const body = draft.content.body;
  if (body && body.length <= COPY_LIMIT) keyboard.copyText("Copy", body);
  keyboard.row().text("Mark as sent", `s|${jobKey}|sent`);
  return keyboard;
}

const block = (text: string): string => `<pre>${escapeHtml(text)}</pre>`;

export interface DraftView {
  job: JobExtraction;
  checklist: string[];
  unresolved: string[];
  quality: QualityItem[];
  connectionNoteLimit: number;
}

const MARKS: Record<QualityItem["state"], string> = {
  passed: "✓",
  fixed: "✓",
  failed: "✗",
  "not run": "–",
};

export function renderQuality(quality: QualityItem[]): string {
  if (quality.length === 0) return "";
  const lines = quality.map((q) => {
    const note = q.state === "fixed" ? ", fixed" : q.state === "not run" ? ", not run" : "";
    return `${MARKS[q.state]} ${q.name}${note}`;
  });
  return `<b>Quality</b>\n${lines.join("\n")}`;
}

// The top of the result: what the message is for, and for applications the fit score.
export function renderHeader(draft: StoredDraft, view: DraftView): string {
  const { job } = view;
  const label = channelSpec(draft.kind, draft.channel, view).label;
  const role = [job.role.value, job.company.value].filter(Boolean).join(" · ");
  if (draft.kind === "general") {
    const who = job.contact_name.value;
    return [`<b>${escapeHtml(who ? `Message for ${who}` : "Message")}</b>`, escapeHtml(role)]
      .filter(Boolean)
      .join("\n");
  }
  const { fit_score: score, fit_reasons: reasons } = draft.content;
  const title =
    draft.kind === "application" ? role || label : `${label}${role ? ` · ${role}` : ""}`;
  const lines = [`<b>${escapeHtml(title)}</b>`];
  const meta = [
    draft.kind === "application" && role ? label : "",
    score != null ? `Fit ${score}/100` : "",
  ]
    .filter(Boolean)
    .join(" · ");
  if (meta) lines.push(escapeHtml(meta));
  for (const reason of reasons) lines.push(escapeHtml(reason));
  return lines.join("\n");
}

export function renderDraft(draft: StoredDraft, view: DraftView): string[] {
  const { content } = draft;
  const { checklist, unresolved } = view;
  const parts = [renderHeader(draft, view)];
  if (content.subject) parts.push(`Subject\n${block(content.subject)}`);
  if (content.body) parts.push(block(content.body));
  for (const answer of content.form_answers) {
    parts.push(`${escapeHtml(answer.question)}\n${block(answer.answer)}`);
  }

  const list = (title: string, items: string[]) =>
    items.length
      ? `<b>${title}</b>\n${items.map((i) => `• ${escapeHtml(i.slice(0, 300))}`).join("\n")}`
      : "";

  // The draft is its own message, so one tap copies it without the notes.
  return [
    ...pack(parts),
    ...pack([
      renderQuality(view.quality),
      list("Before you send", checklist),
      list("Gaps, only for you", content.gaps.slice(0, 6)),
      list("Still needs you", unresolved.slice(0, 6)),
    ]),
  ];
}

function pack(parts: string[]): string[] {
  const messages: string[] = [];
  for (const part of parts.filter(Boolean)) {
    const last = messages.at(-1);
    if (last !== undefined && last.length + part.length + 2 <= MAX_MESSAGE) {
      messages[messages.length - 1] = `${last}\n\n${part}`;
    } else {
      messages.push(part);
    }
  }
  return messages;
}
