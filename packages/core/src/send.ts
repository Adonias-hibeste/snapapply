// Getting a proposal out: the text for each place it goes, and what must be fixed first.
// Nothing here sends anything; the web app copies, makes a Gmail draft or emails only after
// the user clicks (ADR 0009).
import { ADD_MARK } from "./checks/edit.js";
import { docToText, type Doc, type DocParagraph } from "./documents.js";

/** Hard limits of the places a proposal is pasted into; past them the text is cut or refused. */
export const PLATFORM_LIMITS: Partial<Record<string, number>> = {
  linkedin_message: 8000,
  upwork: 5000,
  chat: 4096,
};

export interface SendText {
  /** What to paste: plain text shaped for the channel. */
  text: string;
  /** The same as simple HTML, for email clients that keep formatting. */
  html: string;
  chars: number;
  /** The channel's hard limit, or null when there is none. */
  limit: number | null;
  /** Reasons the proposal cannot go out yet; empty when it can. */
  blockers: string[];
}

const escape = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function paragraphHtml(p: DocParagraph): string {
  return (p.content ?? [])
    .map((n) => {
      if (n.type === "hardBreak") return "<br>";
      let html = escape(n.text);
      const marks = new Set((n.marks ?? []).map((m) => m.type));
      if (marks.has("italic")) html = `<em>${html}</em>`;
      if (marks.has("bold")) html = `<strong>${html}</strong>`;
      return html;
    })
    .join("");
}

export function docToHtml(doc: Doc): string {
  return doc.content
    .map((block) => {
      if (block.type === "paragraph") return `<p>${paragraphHtml(block)}</p>`;
      const tag = block.type === "orderedList" ? "ol" : "ul";
      const start =
        block.type === "orderedList" && (block.attrs.start ?? 1) !== 1
          ? ` start="${String(block.attrs.start)}"`
          : "";
      const items = block.content
        .map((item) => `<li>${item.content.map(paragraphHtml).join("<br>")}</li>`)
        .join("");
      return `<${tag}${start}>${items}</${tag}>`;
    })
    .join("");
}

/** The `[ADD: …]` facts still missing in a text. */
export const missingFacts = (text: string): string[] =>
  [...text.matchAll(ADD_MARK)].map((m) => (m[1] ?? "").trim());

/**
 * The proposal as it goes to `channel`. A LinkedIn connection note has no line breaks, so they
 * become spaces. Blockers: missing facts, an empty text, a missing email subject, a text over
 * the platform's limit.
 */
export function prepareSend(
  doc: Doc,
  subject: string | null,
  channel: string,
  options: { connectionNoteLimit: number },
): SendText {
  let text = docToText(doc);
  if (channel === "linkedin_note") text = text.replace(/\s*\n+\s*/g, " ").trim();
  const limit =
    channel === "linkedin_note" ? options.connectionNoteLimit : (PLATFORM_LIMITS[channel] ?? null);
  // Counted as the platforms count them (UTF-16 units, as in their JavaScript limits).
  const chars = text.length;

  const blockers: string[] = [];
  const missing = missingFacts(`${subject ?? ""}\n${text}`);
  if (missing.length) {
    blockers.push(
      `Fill in ${missing.length === 1 ? "the missing fact" : `${String(missing.length)} missing facts`}: ${missing.join("; ")}.`,
    );
  }
  if (!text.trim()) blockers.push("The proposal is empty.");
  if (channel === "email" && !subject?.trim()) blockers.push("Add a subject line.");
  if (limit !== null && chars > limit) {
    blockers.push(
      `${String(chars - limit)} characters over the limit of ${String(limit)}. Make it shorter.`,
    );
  }
  return { text, html: docToHtml(doc), chars, limit, blockers };
}
