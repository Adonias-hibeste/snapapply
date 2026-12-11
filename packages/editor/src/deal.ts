// The deal document editor's schema: the proposal's nodes plus headings, `variable` (a value
// filled from the deal, like the total) and `dataBlock` (a table, like the price table). Both
// are atoms: the user moves or deletes them but never types inside, so a value is never
// copied into the text by hand. What they show comes from a `DealView` the page keeps current.
import { Node, mergeAttributes, type Extensions } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import UniqueID from "@tiptap/extension-unique-id";
import { newBlockId } from "@applyvue/core/documents";

export const DEAL_BLOCK_TYPES = [
  "paragraph",
  "heading",
  "bulletList",
  "orderedList",
  "listItem",
  "dataBlock",
  "clause",
];

/** What the variables and tables show. The page updates it when the deal changes. */
export interface DealView {
  /** The value's text, or null when the deal doesn't have it. */
  value: (key: string) => string | null;
  label: (key: string) => string;
  /** A table's HTML, from the shared renderer (already escaped). */
  table: (key: string) => string;
}

/** Holds the current view and repaints every variable and table when it changes. */
export class DealBridge {
  private listeners = new Set<() => void>();
  constructor(public view: DealView) {}
  set(view: DealView): void {
    this.view = view;
    for (const paint of this.listeners) paint();
  }
  watch(paint: () => void): () => void {
    this.listeners.add(paint);
    return () => this.listeners.delete(paint);
  }
}

interface Options {
  bridge: DealBridge | null;
}

const keyAttr = {
  key: {
    default: null,
    parseHTML: (el: HTMLElement) => el.getAttribute("data-key"),
    renderHTML: (a: { key?: unknown }) => ({ "data-key": typeof a.key === "string" ? a.key : "" }),
  },
};

export const Variable = Node.create<Options>({
  name: "variable",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,
  addOptions: () => ({ bridge: null }),
  addAttributes: () => keyAttr,
  parseHTML: () => [{ tag: "span[data-variable]" }],
  renderHTML: ({ HTMLAttributes }) => [
    "span",
    mergeAttributes(HTMLAttributes, { "data-variable": "" }),
  ],
  renderText: ({ node }) => `{{${String(node.attrs.key)}}}`,
  addNodeView() {
    const bridge = this.options.bridge;
    return ({ node }) => {
      let key = String(node.attrs.key);
      const dom = document.createElement("span");
      dom.contentEditable = "false";
      const paint = () => {
        const value = bridge?.view.value(key) ?? null;
        const label = bridge?.view.label(key) ?? key;
        dom.className = value === null ? "deal-var deal-var-missing" : "deal-var";
        dom.textContent = value ?? `[ADD: ${label}]`;
        dom.title = label;
      };
      paint();
      const stop = bridge?.watch(paint);
      return {
        dom,
        update: (next) => {
          if (next.type.name !== "variable") return false;
          key = String(next.attrs.key);
          paint();
          return true;
        },
        destroy: () => stop?.(),
      };
    };
  },
});

export const DataBlock = Node.create<Options>({
  name: "dataBlock",
  group: "block",
  atom: true,
  draggable: true,
  selectable: true,
  addOptions: () => ({ bridge: null }),
  addAttributes: () => keyAttr,
  parseHTML: () => [{ tag: "div[data-block]" }],
  renderHTML: ({ HTMLAttributes }) => [
    "div",
    mergeAttributes(HTMLAttributes, { "data-block": "" }),
  ],
  addNodeView() {
    const bridge = this.options.bridge;
    return ({ node }) => {
      let key = String(node.attrs.key);
      const dom = document.createElement("div");
      dom.contentEditable = "false";
      dom.className = "deal-block";
      const label = document.createElement("div");
      label.className = "deal-block-label";
      const body = document.createElement("div");
      body.className = "deal-block-body";
      dom.append(label, body);
      const paint = () => {
        label.textContent = bridge?.view.label(key) ?? key;
        // The shared renderer escapes every value, so this is safe HTML.
        body.innerHTML = bridge?.view.table(key) ?? "";
      };
      paint();
      const stop = bridge?.watch(paint);
      return {
        dom,
        update: (next) => {
          if (next.type.name !== "dataBlock") return false;
          key = String(next.attrs.key);
          paint();
          return true;
        },
        destroy: () => stop?.(),
      };
    };
  },
});

/**
 * A contract clause: ordinary blocks the user edits, grouped under the library key it came from,
 * so the sidebar knows which clauses are on. Isolating, so Backspace never merges two clauses.
 */
export const Clause = Node.create({
  name: "clause",
  group: "block",
  content: "(paragraph|heading|bulletList|orderedList|dataBlock)+",
  defining: true,
  isolating: true,
  addAttributes: () => keyAttr,
  parseHTML: () => [{ tag: "section[data-clause]" }],
  renderHTML: ({ HTMLAttributes }) => [
    "section",
    mergeAttributes(HTMLAttributes, { "data-clause": "" }),
    0,
  ],
});

export function dealExtensions(bridge: DealBridge | null = null): Extensions {
  return [
    StarterKit.configure({
      heading: { levels: [1, 2, 3] },
      blockquote: false,
      codeBlock: false,
      code: false,
      horizontalRule: false,
      strike: false,
      underline: false,
      link: false,
      trailingNode: false,
    }),
    Variable.configure({ bridge }),
    DataBlock.configure({ bridge }),
    Clause,
    UniqueID.configure({ types: DEAL_BLOCK_TYPES, generateID: newBlockId }),
  ];
}
