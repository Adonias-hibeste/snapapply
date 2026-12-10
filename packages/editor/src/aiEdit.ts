// AI edits on the proposal, without React: what text to send for a selection, how the answer
// maps back to document positions, a preview the user can accept or reject change by change,
// and applying the accepted changes as one transaction (one undo step).
import { Extension } from "@tiptap/core";
import { closeHistory } from "@tiptap/pm/history";
import { Fragment, Slice, type Node as PMNode, type Schema } from "@tiptap/pm/model";
import { Plugin, PluginKey, type EditorState, type Transaction } from "@tiptap/pm/state";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";
import { diffText } from "@applyvue/core/diff";
import { docFromText, newBlockId } from "@applyvue/core/documents";

/** A piece of one paragraph that the edit covers. Offsets in its text equal document positions. */
export interface Segment {
  from: number;
  to: number;
  text: string;
}

export interface EditTarget {
  segments: Segment[];
  /** What the model gets: the segments joined by blank lines. */
  text: string;
  /** True when nothing was selected and the whole proposal is the target. */
  whole: boolean;
}

/** A proposed change at document positions. `blocks` replaces paragraphs (the fallback). */
export interface DocChange {
  from: number;
  to: number;
  insert: string;
  before: string;
  blocks?: boolean;
}

/**
 * The text an edit works on: the selection clipped to each paragraph it touches, or every
 * paragraph when nothing is selected. Line breaks count as one character, "\n", so offsets in a
 * segment's text are document positions from `from`.
 */
export function editTarget(doc: PMNode, from: number, to: number): EditTarget {
  const whole = from === to;
  const start = whole ? 0 : from;
  const end = whole ? doc.content.size : to;
  const segments: Segment[] = [];
  doc.nodesBetween(start, end, (node, pos) => {
    if (!node.isTextblock) return true;
    const segFrom = Math.max(start, pos + 1);
    const segTo = Math.min(end, pos + node.nodeSize - 1);
    if (segTo > segFrom) {
      segments.push({
        from: segFrom,
        to: segTo,
        text: doc.textBetween(segFrom, segTo, "\n", "\n"),
      });
    }
    return false;
  });
  return { segments, text: segments.map((s) => s.text).join("\n\n"), whole };
}

const paragraphs = (text: string) =>
  text
    .replace(/\r\n?/g, "\n")
    .split(/\n{2,}/)
    .map((p) => p.replace(/^\n+|\n+$/g, ""));

/**
 * The model's answer as changes. When it kept the paragraph count, each paragraph is diffed word
 * by word; otherwise the whole target is one change that replaces the paragraphs.
 */
export function changesFor(target: EditTarget, output: string): DocChange[] {
  const parts = paragraphs(output.trim());
  if (parts.length === target.segments.length) {
    return target.segments.flatMap((seg, k) =>
      diffText(seg.text, parts[k] ?? "").map((c) => ({
        from: seg.from + c.from,
        to: seg.from + c.to,
        insert: c.insert,
        before: seg.text.slice(c.from, c.to),
      })),
    );
  }
  const first = target.segments[0];
  const last = target.segments.at(-1);
  if (!first || !last) return [];
  return [
    { from: first.from, to: last.to, insert: output.trim(), before: target.text, blocks: true },
  ];
}

/** Text with line breaks as hard breaks, keeping the marks found at the position. */
function inlineContent(schema: Schema, text: string, state: EditorState, pos: number): Fragment {
  const marks = state.doc.resolve(pos).marks();
  const nodes: PMNode[] = [];
  text.split("\n").forEach((line, i) => {
    const hardBreak = schema.nodes.hardBreak;
    if (i > 0 && hardBreak) nodes.push(hardBreak.create());
    if (line) nodes.push(schema.text(line, marks));
  });
  return Fragment.from(nodes);
}

/**
 * Applies the accepted changes in one transaction, kept apart from typing in the undo history,
 * so one ⌘Z takes the whole AI change back.
 */
export function applyChangesTr(
  state: EditorState,
  changes: DocChange[],
  accepted: ReadonlySet<number>,
): Transaction {
  const tr = closeHistory(state.tr);
  const { schema } = state;
  // From the end, so earlier positions stay valid.
  for (let k = changes.length - 1; k >= 0; k--) {
    const c = changes[k];
    if (!c || !accepted.has(k)) continue;
    if (c.blocks) {
      const doc = docFromText(c.insert, newBlockId);
      const blocks = doc.content.map((b) => schema.nodeFromJSON(b));
      // Paragraphs replace paragraphs: the slice opens into the first and last textblock.
      const $from = tr.doc.resolve(c.from);
      const $to = tr.doc.resolve(c.to);
      if ($from.parent === $to.parent && blocks.length === 1 && blocks[0]) {
        tr.replaceWith(c.from, c.to, inlineContent(schema, c.insert, state, c.from));
      } else {
        tr.replaceRange(c.from, c.to, new Slice(Fragment.from(blocks), 1, 1));
      }
    } else {
      tr.replaceWith(c.from, c.to, inlineContent(schema, c.insert, state, c.from));
    }
  }
  tr.setMeta("addToHistory", true);
  return closeHistory(tr);
}

// The preview: struck-through removals, highlighted additions, a ✓/✗ per change.

export interface PreviewState {
  changes: DocChange[];
  rejected: Set<number>;
  /** While the model writes: the range it will change, shown with a shimmer. */
  pending: { from: number; to: number } | null;
}
type PreviewMeta =
  | { type: "show"; changes: DocChange[] }
  | { type: "pending"; from: number; to: number }
  | { type: "toggle"; index: number }
  | { type: "clear" };

export const aiPreviewKey = new PluginKey<PreviewState>("aiPreview");
const EMPTY: PreviewState = { changes: [], rejected: new Set(), pending: null };

export function previewState(state: EditorState): PreviewState {
  return aiPreviewKey.getState(state) ?? EMPTY;
}
export const setPreviewMeta = (tr: Transaction, meta: PreviewMeta) =>
  tr.setMeta(aiPreviewKey, meta);

function changeWidget(view: EditorView, change: DocChange, index: number, rejected: boolean) {
  const wrap = document.createElement("span");
  wrap.className = "ai-change";
  if (change.insert) {
    const ins = document.createElement("span");
    ins.className = rejected ? "ai-ins ai-rejected" : "ai-ins";
    ins.textContent = change.insert;
    wrap.append(ins);
  }
  const button = (label: string, keep: boolean) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = keep === !rejected ? "ai-choice ai-choice-on" : "ai-choice";
    b.textContent = keep ? "✓" : "✕";
    b.setAttribute("aria-label", label);
    b.setAttribute("aria-pressed", String(keep === !rejected));
    b.addEventListener("mousedown", (e) => {
      e.preventDefault();
      if (keep === rejected)
        view.dispatch(setPreviewMeta(view.state.tr, { type: "toggle", index }));
    });
    return b;
  };
  wrap.append(button("Keep this change", true), button("Drop this change", false));
  return wrap;
}

function decorations(doc: PMNode, preview: PreviewState): DecorationSet {
  const decos: Decoration[] = [];
  if (preview.pending) {
    decos.push(
      Decoration.inline(preview.pending.from, preview.pending.to, { class: "ai-pending" }),
    );
  }
  preview.changes.forEach((c, i) => {
    const rejected = preview.rejected.has(i);
    if (c.to > c.from) {
      decos.push(
        Decoration.inline(c.from, c.to, { class: rejected ? "ai-del ai-rejected" : "ai-del" }),
      );
    }
    decos.push(
      Decoration.widget(c.to, (view) => changeWidget(view, c, i, rejected), {
        side: 1,
        key: `ai-${String(i)}-${String(rejected)}`,
        ignoreSelection: true,
      }),
    );
  });
  return DecorationSet.create(doc, decos);
}

/** Holds the preview; the document cannot change while one is shown. */
export const AiPreview = Extension.create({
  name: "aiPreview",
  addProseMirrorPlugins() {
    return [
      new Plugin<PreviewState>({
        key: aiPreviewKey,
        state: {
          init: () => EMPTY,
          apply(tr, value) {
            const meta = tr.getMeta(aiPreviewKey) as PreviewMeta | undefined;
            if (!meta) return value;
            if (meta.type === "clear") return EMPTY;
            if (meta.type === "pending")
              return { ...EMPTY, pending: { from: meta.from, to: meta.to } };
            if (meta.type === "show")
              return { changes: meta.changes, rejected: new Set(), pending: null };
            const rejected = new Set(value.rejected);
            if (rejected.has(meta.index)) rejected.delete(meta.index);
            else rejected.add(meta.index);
            return { ...value, rejected };
          },
        },
        // Typing during a preview would move the positions it points at.
        filterTransaction(tr, state) {
          const preview = aiPreviewKey.getState(state);
          const busy = preview && (preview.changes.length > 0 || preview.pending);
          return !busy || !tr.docChanged || tr.getMeta(aiPreviewKey) !== undefined;
        },
        props: {
          decorations(state) {
            return decorations(state.doc, aiPreviewKey.getState(state) ?? EMPTY);
          },
        },
      }),
    ];
  },
});

/** Applies the changes the user kept and clears the preview, in one transaction. */
export function acceptPreviewTr(state: EditorState): Transaction | null {
  const preview = previewState(state);
  if (preview.changes.length === 0) return null;
  const kept = new Set(preview.changes.map((_, i) => i).filter((i) => !preview.rejected.has(i)));
  return setPreviewMeta(applyChangesTr(state, preview.changes, kept), { type: "clear" });
}
