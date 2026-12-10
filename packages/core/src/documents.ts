// Proposal documents as ProseMirror JSON. Plain functions over the JSON, so the worker, the bot
// and tests can read and build documents without an editor. Every block has a stable `id`
// attribute: AI edits (M3 step 4) point at blocks by id.
import { z } from "zod";

/** Block ids are short random strings; the editor makes them the same way. */
export type NewId = () => string;

/** A short random block id, the same in the browser, the server and the worker. */
export const newBlockId: NewId = () =>
  globalThis.crypto.randomUUID().replaceAll("-", "").slice(0, 12);

// What the editor may save: the node and mark types it allows, nothing else.
const blockId = z.string().min(1).max(64);
const text = z.object({
  type: z.literal("text"),
  text: z.string().min(1).max(20_000),
  marks: z
    .array(z.object({ type: z.enum(["bold", "italic"]) }))
    .max(2)
    .optional(),
});
const inline = z.union([text, z.object({ type: z.literal("hardBreak") })]);
const paragraph = z.object({
  type: z.literal("paragraph"),
  attrs: z.object({ id: blockId }),
  content: z.array(inline).max(2000).optional(),
});
const listItem = z.object({
  type: z.literal("listItem"),
  attrs: z.object({ id: blockId }),
  content: z.array(paragraph).min(1).max(20),
});
const list = z.object({
  type: z.enum(["bulletList", "orderedList"]),
  attrs: z.object({ id: blockId, start: z.number().int().min(0).max(10_000).optional() }),
  content: z.array(listItem).min(1).max(200),
});
export const docSchema = z.object({
  type: z.literal("doc"),
  content: z.array(z.union([paragraph, list])).max(500),
});

export type Doc = z.infer<typeof docSchema>;
export type DocBlock = Doc["content"][number];
export type DocParagraph = z.infer<typeof paragraph>;
export type DocInline = z.infer<typeof inline>;

function inlineFrom(line: string): DocInline[] {
  return line ? [{ type: "text", text: line }] : [];
}

function paragraphFrom(lines: string[], newId: NewId): DocParagraph {
  const content = lines.flatMap((line, i) =>
    i === 0 ? inlineFrom(line) : [{ type: "hardBreak" } as const, ...inlineFrom(line)],
  );
  return { type: "paragraph", attrs: { id: newId() }, ...(content.length ? { content } : {}) };
}

const BULLET = /^\s*[-•*]\s+(.*)$/;
const NUMBERED = /^\s*(\d+)[.)]\s+(.*)$/;

/**
 * A plain-text draft as a document: blank lines split paragraphs, single line breaks stay line
 * breaks, and paragraphs made only of "- " or "1. " lines become lists.
 */
export function docFromText(source: string, newId: NewId): Doc {
  const blocks = source
    .replace(/\r\n?/g, "\n")
    .split(/\n{2,}/)
    .map((block) => block.replace(/^\n+|\n+$/g, ""))
    .filter((block) => block.trim() !== "");
  return {
    type: "doc",
    content: blocks.map((block): DocBlock => {
      const lines = block.split("\n");
      const bullets = lines.map((l) => BULLET.exec(l));
      const numbers = lines.map((l) => NUMBERED.exec(l));
      if (bullets.every(Boolean) || numbers.every(Boolean)) {
        const ordered = !bullets.every(Boolean);
        const items = ordered ? numbers.map((m) => m?.[2] ?? "") : bullets.map((m) => m?.[1] ?? "");
        const start = ordered ? Number(numbers[0]?.[1] ?? 1) : undefined;
        return {
          type: ordered ? "orderedList" : "bulletList",
          // Numbered lists always say where they start, as the editor writes them.
          attrs: { id: newId(), ...(start !== undefined ? { start } : {}) },
          content: items.map((item) => ({
            type: "listItem",
            attrs: { id: newId() },
            content: [paragraphFrom([item], newId)],
          })),
        };
      }
      return paragraphFrom(lines, newId);
    }),
  };
}

const paragraphText = (p: DocParagraph) =>
  (p.content ?? []).map((n) => (n.type === "text" ? n.text : "\n")).join("");

/** The document as plain text, for copying into LinkedIn, Upwork, email and the checks. */
export function docToText(doc: Doc): string {
  return doc.content
    .map((block) => {
      if (block.type === "paragraph") return paragraphText(block);
      const start = block.attrs.start ?? 1;
      return block.content
        .map((item, i) => {
          const marker = block.type === "orderedList" ? `${String(start + i)}.` : "-";
          return `${marker} ${item.content.map(paragraphText).join("\n")}`;
        })
        .join("\n");
    })
    .join("\n\n")
    .trim();
}

/** Every block id in document order: paragraphs, lists and list items. */
export function blockIds(doc: Doc): string[] {
  return doc.content.flatMap((block) =>
    block.type === "paragraph"
      ? [block.attrs.id]
      : [
          block.attrs.id,
          ...block.content.flatMap((item) => [
            item.attrs.id,
            ...item.content.map((p) => p.attrs.id),
          ]),
        ],
  );
}
