"use client";

import {
  EditorContent,
  useEditor,
  useEditorState,
  type Editor,
  type JSONContent,
} from "@tiptap/react";
import { Bold, Heading2, Italic, List, ListOrdered, Redo2, Undo2 } from "lucide-react";
import { useEffect, useRef } from "react";
import { cx } from "@applyvue/ui/cx";
import {
  DATA_BLOCKS,
  DATA_BLOCK_LABELS,
  VARIABLE_KEYS,
  VARIABLE_LABELS,
  dealDocSchema,
  type DealDoc,
} from "@applyvue/core/deal/document";
import { DealBridge, dealExtensions, type DealView } from "@applyvue/editor/deal";
import { saveDealDocument } from "@/lib/deal/actions";
import { statusText, useAutosave, type SaveStatus } from "./useAutosave";

const NONE = {
  bold: false,
  italic: false,
  heading: false,
  bullet: false,
  ordered: false,
  undo: false,
  redo: false,
};

/**
 * A budget, timeline or contract document, autosaved. Values and tables are filled from the deal through
 * `view`; when the deal changes, they repaint without touching the text.
 */
export function DealDocEditor({
  documentId,
  version,
  content,
  view,
  label,
  onChange,
  onSaved,
  onEditor,
  onStatus,
}: {
  documentId: string;
  version: number;
  content: DealDoc;
  view: DealView;
  label: string;
  onChange: (doc: DealDoc) => void;
  onSaved: () => void;
  /** The save status, so the page knows when everything is stored (before sharing). */
  onStatus?: (status: SaveStatus) => void;
  /** The editor, for changes made from outside it (turning a clause on or off). */
  onEditor?: (editor: Editor | null) => void;
}) {
  const bridge = useRef<DealBridge | null>(null);
  bridge.current ??= new DealBridge(view);
  useEffect(() => {
    bridge.current?.set(view);
  }, [view]);

  const latest = useRef<string>(JSON.stringify(content));
  const save = useAutosave(
    version,
    (base) => saveDealDocument(documentId, base, latest.current),
    onSaved,
  );

  useEffect(() => {
    onStatus?.(save.status);
  }, [onStatus, save.status]);

  const editor = useEditor({
    extensions: dealExtensions(bridge.current),
    content: content as JSONContent,
    immediatelyRender: false,
    editorProps: {
      attributes: {
        class: "deal-editor",
        "aria-label": label,
        role: "textbox",
        "aria-multiline": "true",
      },
    },
    onUpdate: ({ editor: e }) => {
      const json = e.getJSON();
      latest.current = JSON.stringify(json);
      const parsed = dealDocSchema.safeParse(json);
      if (parsed.success) onChange(parsed.data);
      save.changed();
    },
  });

  // Through a ref, so a new callback each render does not hand the editor over again.
  const handOver = useRef(onEditor);
  handOver.current = onEditor;
  useEffect(() => {
    handOver.current?.(editor);
    return () => handOver.current?.(null);
  }, [editor]);

  const active = useEditorState({
    editor,
    selector: ({ editor: e }) =>
      e
        ? {
            bold: e.isActive("bold"),
            italic: e.isActive("italic"),
            heading: e.isActive("heading", { level: 2 }),
            bullet: e.isActive("bulletList"),
            ordered: e.isActive("orderedList"),
            undo: e.can().undo(),
            redo: e.can().redo(),
          }
        : NONE,
  });
  // Null before the editor exists. tsc sees that; typed lint reads Tiptap's types as non-null.
  // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-assertion
  const tools = (active as typeof active | null) ?? NONE;

  const tool = (
    name: string,
    Icon: typeof Bold,
    on: boolean,
    run: () => void,
    disabled = false,
  ) => (
    <button
      type="button"
      aria-label={name}
      title={name}
      aria-pressed={on}
      disabled={!editor || disabled}
      onMouseDown={(e) => {
        e.preventDefault();
      }}
      onClick={run}
      className={cx(
        "grid size-8 place-items-center rounded-input text-muted hover:bg-surface-2 hover:text-text disabled:opacity-40",
        on && "bg-surface-2 text-text",
      )}
    >
      <Icon size={16} strokeWidth={1.75} aria-hidden />
    </button>
  );
  const chain = () => editor?.chain().focus();

  return (
    <section className="overflow-hidden rounded-card border border-border bg-surface">
      <header className="flex flex-wrap items-center gap-1 border-b border-border px-2 py-1.5">
        {tool("Bold", Bold, tools.bold, () => chain()?.toggleBold().run())}
        {tool("Italic", Italic, tools.italic, () => chain()?.toggleItalic().run())}
        {tool("Heading", Heading2, tools.heading, () => chain()?.toggleHeading({ level: 2 }).run())}
        {tool("Bullet list", List, tools.bullet, () => chain()?.toggleBulletList().run())}
        {tool("Numbered list", ListOrdered, tools.ordered, () =>
          chain()?.toggleOrderedList().run(),
        )}
        <span className="mx-1 h-5 w-px bg-border" aria-hidden />
        <select
          aria-label="Insert a value"
          value=""
          disabled={!editor}
          onChange={(e) => {
            const key = e.target.value;
            if (key) chain()?.insertContent({ type: "variable", attrs: { key } }).run();
          }}
          className="h-8 rounded-input border border-border bg-surface px-2 text-small"
        >
          <option value="">Insert value…</option>
          {VARIABLE_KEYS.map((k) => (
            <option key={k} value={k}>
              {VARIABLE_LABELS[k]}
            </option>
          ))}
        </select>
        <select
          aria-label="Insert a table"
          value=""
          disabled={!editor}
          onChange={(e) => {
            const key = e.target.value;
            if (key) chain()?.insertContent({ type: "dataBlock", attrs: { key } }).run();
          }}
          className="h-8 rounded-input border border-border bg-surface px-2 text-small"
        >
          <option value="">Insert table…</option>
          {DATA_BLOCKS.map((k) => (
            <option key={k} value={k}>
              {DATA_BLOCK_LABELS[k]}
            </option>
          ))}
        </select>
        <span className="mx-1 h-5 w-px bg-border" aria-hidden />
        {tool("Undo", Undo2, false, () => chain()?.undo().run(), !tools.undo)}
        {tool("Redo", Redo2, false, () => chain()?.redo().run(), !tools.redo)}
        <span
          className={cx(
            "ml-auto px-2 text-caption",
            save.status === "conflict" || save.status === "failed" ? "text-danger" : "text-muted",
          )}
          role="status"
        >
          {statusText(save.status)}
        </span>
      </header>
      <div className="px-5 py-4">
        <EditorContent editor={editor} />
      </div>
    </section>
  );
}
