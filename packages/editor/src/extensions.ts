// The proposal editor's schema. Messages for LinkedIn, Upwork and email are plain text, so the
// editor allows only what survives being pasted there: paragraphs, line breaks, lists, bold and
// italic. Every block gets a stable id (UniqueID) that AI edits point at.
import type { Extensions } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import UniqueID from "@tiptap/extension-unique-id";
import { newBlockId } from "@applyvue/core/documents";

export const BLOCK_TYPES = ["paragraph", "bulletList", "orderedList", "listItem"];

export function proposalExtensions(): Extensions {
  return [
    StarterKit.configure({
      heading: false,
      blockquote: false,
      codeBlock: false,
      code: false,
      horizontalRule: false,
      strike: false,
      underline: false,
      link: false,
      trailingNode: false,
    }),
    UniqueID.configure({ types: BLOCK_TYPES, generateID: newBlockId }),
  ];
}
