"use client";

import type { Editor } from "@tiptap/react";
import { useEditorState } from "@tiptap/react";
import {
  Check,
  ChevronDown,
  CircleAlert,
  CornerDownLeft,
  LoaderCircle,
  Sparkles,
  X,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { cx } from "@applyvue/ui/cx";
import {
  acceptPreviewTr,
  changesFor,
  editTarget,
  previewState,
  setPreviewMeta,
  type DocChange,
  type EditTarget,
} from "@applyvue/editor/aiEdit";

/** The route's limit for one edit. */
const MAX_CHARS = 4000;

const ACTIONS = [
  { key: "shorter", label: "Shorter" },
  { key: "clearer", label: "Clearer" },
  { key: "grammar", label: "Fix grammar" },
  { key: "confident", label: "More confident" },
  { key: "friendlier", label: "Friendlier" },
  { key: "technical", label: "More technical" },
  { key: "simpler", label: "Simpler English" },
  { key: "translate", label: "Translate…" },
  { key: "ask", label: "Ask…" },
] as const;
type ActionKey = (typeof ACTIONS)[number]["key"];
const MAIN: ActionKey[] = ["shorter", "clearer", "grammar"];

type Phase =
  | { kind: "idle" }
  | { kind: "command"; target: EditTarget; mode: "pick" | "ask" | "translate" }
  | { kind: "streaming"; target: EditTarget; label: string; text: string }
  | {
      kind: "preview";
      label: string;
      changes: DocChange[];
      warnings: string[];
      missing: string[];
    }
  | { kind: "message"; text: string; tone: "muted" | "warning" };

interface Done {
  text: string;
  warnings: string[];
  missing: string[];
}

/** Reads the route's server-sent events; calls onDelta per piece and returns the "done" data. */
async function streamEdit(
  body: object,
  signal: AbortSignal,
  onDelta: (text: string) => void,
): Promise<Done> {
  const res = await fetch("/api/ai/edit", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok || !res.body) {
    const json = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(json?.error ?? "The edit failed. Try again.");
  }
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += value;
    let end;
    while ((end = buffer.indexOf("\n\n")) >= 0) {
      const raw = buffer.slice(0, end);
      buffer = buffer.slice(end + 2);
      const name = /^event: (.*)$/m.exec(raw)?.[1];
      const data = /^data: (.*)$/m.exec(raw)?.[1];
      if (!name || !data) continue;
      const parsed = JSON.parse(data) as Record<string, unknown>;
      if (name === "delta" && typeof parsed.text === "string") onDelta(parsed.text);
      if (name === "error") {
        throw new Error(typeof parsed.message === "string" ? parsed.message : "The edit failed.");
      }
      if (name === "done") return parsed as unknown as Done;
    }
  }
  throw new Error("The edit stopped before it finished. Try again.");
}

/**
 * The AI tools on the proposal: a bar over selected text, ⌘K for a command (on the selection,
 * or on the whole proposal when nothing is selected), the streamed answer, then a preview the
 * user keeps or drops change by change. Keeping applies one undo step and saves it as its own
 * history entry.
 */
export function AiTools({
  editor,
  box,
  onAccepted,
}: {
  editor: Editor | null;
  box: RefObject<HTMLDivElement | null>;
  onAccepted: (label: string) => void;
}) {
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const [query, setQuery] = useState("");
  const [more, setMore] = useState(false);
  const abort = useRef<AbortController | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const sel = useEditorState({
    editor,
    selector: ({ editor: e }) =>
      e
        ? {
            from: e.state.selection.from,
            to: e.state.selection.to,
            focused: e.isFocused,
            rejected: previewState(e.state).rejected.size,
          }
        : null,
  });

  const clear = useCallback(() => {
    abort.current?.abort();
    abort.current = null;
    if (editor) editor.view.dispatch(setPreviewMeta(editor.state.tr, { type: "clear" }));
    setPhase({ kind: "idle" });
    setQuery("");
    setMore(false);
  }, [editor]);

  const run = useCallback(
    async (target: EditTarget, action: ActionKey, instruction?: string) => {
      if (!editor) return;
      const label =
        action === "ask"
          ? `Asked: ${instruction ?? ""}`
          : action === "translate"
            ? `Translated to ${instruction ?? ""}`
            : (ACTIONS.find((a) => a.key === action)?.label ?? "AI edit");
      if (!target.text.trim()) {
        setPhase({ kind: "message", text: "There's no text to edit yet.", tone: "muted" });
        return;
      }
      if (target.text.length > MAX_CHARS) {
        setPhase({
          kind: "message",
          text: "Select a shorter part (up to 4000 characters) and try again.",
          tone: "warning",
        });
        return;
      }
      const first = target.segments[0];
      const last = target.segments.at(-1);
      if (first && last) {
        // The selection highlight would hide the preview colours, so the cursor goes to the end.
        editor.commands.setTextSelection(last.to);
        editor.view.dispatch(
          setPreviewMeta(editor.state.tr, { type: "pending", from: first.from, to: last.to }),
        );
      }
      const controller = new AbortController();
      abort.current = controller;
      setPhase({ kind: "streaming", target, label, text: "" });
      // The rest of the proposal is context, so an edited part still fits the whole.
      const all = editor.state.doc.textBetween(0, editor.state.doc.content.size, "\n\n", "\n");
      try {
        const done = await streamEdit(
          {
            action,
            text: target.text,
            ...(instruction ? { instruction } : {}),
            ...(target.whole ? {} : { context: all.slice(0, MAX_CHARS) }),
          },
          controller.signal,
          (piece) => {
            setPhase((p) => (p.kind === "streaming" ? { ...p, text: p.text + piece } : p));
          },
        );
        const changes = changesFor(target, done.text);
        if (changes.length === 0) {
          editor.view.dispatch(setPreviewMeta(editor.state.tr, { type: "clear" }));
          setPhase({ kind: "message", text: "No changes needed.", tone: "muted" });
          return;
        }
        editor.view.dispatch(setPreviewMeta(editor.state.tr, { type: "show", changes }));
        setPhase({
          kind: "preview",
          label,
          changes,
          warnings: done.warnings,
          missing: done.missing,
        });
      } catch (error) {
        if (controller.signal.aborted) return;
        editor.view.dispatch(setPreviewMeta(editor.state.tr, { type: "clear" }));
        setPhase({ kind: "message", text: (error as Error).message, tone: "warning" });
      } finally {
        if (abort.current === controller) abort.current = null;
      }
    },
    [editor],
  );

  const accept = useCallback(() => {
    if (!editor || phase.kind !== "preview") return;
    const total = phase.changes.length;
    const kept = total - previewState(editor.state).rejected.size;
    const tr = acceptPreviewTr(editor.state);
    if (!tr) return;
    editor.view.dispatch(tr);
    setPhase({ kind: "idle" });
    if (kept > 0) {
      onAccepted(
        total === 1 ? phase.label : `${phase.label}, ${String(kept)} of ${String(total)} changes`,
      );
    }
    editor.commands.focus();
  }, [editor, phase, onAccepted]);

  const openCommand = useCallback(() => {
    if (!editor) return;
    const { from, to } = editor.state.selection;
    setPhase({ kind: "command", target: editTarget(editor.state.doc, from, to), mode: "pick" });
    setQuery("");
    requestAnimationFrame(() => input.current?.focus());
  }, [editor]);

  // ⌘K in the editor, ⌘↵ to keep the preview, Esc to stop or drop.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      const inEditor = editor?.view.dom.contains(document.activeElement) ?? false;
      if (mod && e.key.toLowerCase() === "k" && (inEditor || phase.kind === "command")) {
        e.preventDefault();
        if (phase.kind === "command") clear();
        else if (phase.kind === "idle" || phase.kind === "message") openCommand();
      } else if (mod && e.key === "Enter" && phase.kind === "preview") {
        e.preventDefault();
        accept();
      } else if (e.key === "Escape" && phase.kind !== "idle") {
        e.preventDefault();
        clear();
        editor?.commands.focus();
      }
    };
    // Capture phase, so this runs before the app's command palette, which then skips the key.
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
    };
  }, [editor, phase.kind, accept, clear, openCommand]);

  // Stop a running edit if the editor goes away.
  useEffect(() => () => abort.current?.abort(), []);

  // The bar sits over the selection while nothing else is going on.
  let barStyle: { top: number; left: number } | null = null;
  if (editor && sel && sel.focused && sel.to > sel.from && phase.kind === "idle" && box.current) {
    const start = editor.view.coordsAtPos(sel.from);
    const rect = box.current.getBoundingClientRect();
    barStyle = {
      top: Math.max(start.top - rect.top - 44, -40),
      left: Math.min(Math.max(start.left - rect.left, 0), Math.max(rect.width - 360, 0)),
    };
  }
  const selectionTarget = () =>
    editor && sel ? editTarget(editor.state.doc, sel.from, sel.to) : null;

  const pick = (key: ActionKey, target: EditTarget) => {
    setMore(false);
    if (key === "ask" || key === "translate") {
      setPhase({ kind: "command", target, mode: key });
      setQuery("");
      requestAnimationFrame(() => input.current?.focus());
    } else {
      void run(target, key);
    }
  };

  const filtered =
    phase.kind === "command" && phase.mode === "pick"
      ? ACTIONS.filter((a) => a.label.toLowerCase().includes(query.trim().toLowerCase()))
      : [];

  return (
    <>
      {barStyle && (
        <div
          role="toolbar"
          aria-label="Edit with AI"
          className="absolute z-20 flex items-center gap-0.5 rounded-card border border-border bg-surface p-1 shadow-lg"
          style={barStyle}
          // Keep the selection while clicking the bar.
          onMouseDown={(e) => {
            e.preventDefault();
          }}
        >
          <Sparkles size={14} className="mx-1 text-accent" aria-hidden />
          {MAIN.map((key) => (
            <BarButton
              key={key}
              onClick={() => {
                const t = selectionTarget();
                if (t) pick(key, t);
              }}
            >
              {ACTIONS.find((a) => a.key === key)?.label}
            </BarButton>
          ))}
          <div className="relative">
            <BarButton
              aria-expanded={more}
              onClick={() => {
                setMore((v) => !v);
              }}
            >
              More <ChevronDown size={12} aria-hidden />
            </BarButton>
            {more && (
              <div className="absolute top-full left-0 z-30 mt-1 flex w-44 flex-col rounded-card border border-border bg-surface p-1 shadow-lg">
                {ACTIONS.filter((a) => !MAIN.includes(a.key)).map((a) => (
                  <BarButton
                    key={a.key}
                    onClick={() => {
                      const t = selectionTarget();
                      if (t) pick(a.key, t);
                    }}
                  >
                    {a.label}
                  </BarButton>
                ))}
              </div>
            )}
          </div>
          <span className="ml-1 hidden px-1 text-caption text-muted sm:inline">⌘K</span>
        </div>
      )}

      {phase.kind === "command" && (
        <form
          className="mb-4 rounded-card border border-accent/40 bg-surface-2/60 p-2"
          onSubmit={(e) => {
            e.preventDefault();
            const q = query.trim();
            if (phase.mode === "ask" && q) void run(phase.target, "ask", q);
            else if (phase.mode === "translate" && q) void run(phase.target, "translate", q);
            else if (phase.mode === "pick") {
              const match = filtered[0];
              if (match && q && match.label.toLowerCase().startsWith(q.toLowerCase())) {
                pick(match.key, phase.target);
              } else if (q) void run(phase.target, "ask", q);
            }
          }}
        >
          <label className="flex items-center gap-2">
            <Sparkles size={14} className="shrink-0 text-accent" aria-hidden />
            <span className="sr-only">AI command</span>
            <input
              ref={input}
              value={query}
              maxLength={300}
              onChange={(e) => {
                setQuery(e.target.value);
              }}
              placeholder={
                phase.mode === "translate"
                  ? "Which language?"
                  : phase.mode === "ask"
                    ? "What should change?"
                    : phase.target.whole
                      ? "Edit the whole proposal: pick an action or type what to change"
                      : "Edit the selection: pick an action or type what to change"
              }
              className="h-9 min-w-0 flex-1 bg-transparent text-body outline-none placeholder:text-muted"
            />
            <kbd className="text-caption text-muted">Esc</kbd>
          </label>
          {phase.mode === "pick" && (
            <ul className="mt-1 flex flex-wrap gap-1" role="listbox" aria-label="Actions">
              {filtered.map((a) => (
                <li key={a.key}>
                  <BarButton
                    onClick={() => {
                      pick(a.key, phase.target);
                    }}
                  >
                    {a.label}
                  </BarButton>
                </li>
              ))}
            </ul>
          )}
        </form>
      )}

      {phase.kind === "streaming" && (
        <div
          className="mb-4 rounded-card border border-accent/40 bg-surface-2/60 p-3"
          role="status"
        >
          <p className="flex items-center gap-2 text-small font-medium">
            <LoaderCircle size={14} className="animate-spin text-accent" aria-hidden />
            {phase.label}
            <button
              type="button"
              onClick={clear}
              className="ml-auto text-caption font-normal text-muted hover:text-text"
            >
              Stop <kbd>Esc</kbd>
            </button>
          </p>
          {phase.text && (
            <p className="mt-2 line-clamp-6 text-small whitespace-pre-wrap text-muted">
              {phase.text}
            </p>
          )}
        </div>
      )}

      {phase.kind === "preview" && (
        <div className="mb-4 rounded-card border border-accent/40 bg-surface-2/60 p-3">
          <p className="flex flex-wrap items-center gap-2 text-small">
            <Sparkles size={14} className="text-accent" aria-hidden />
            <span className="font-medium">{phase.label}</span>
            <span className="text-muted">
              {phase.changes.length - (sel?.rejected ?? 0)} of {phase.changes.length}{" "}
              {phase.changes.length === 1 ? "change" : "changes"} kept. Use ✓ and ✕ in the text.
            </span>
            <span className="ml-auto flex gap-1">
              <button
                type="button"
                onClick={() => {
                  clear();
                  editor?.commands.focus();
                }}
                className="inline-flex h-8 items-center gap-1 rounded-input px-2 text-small text-muted hover:bg-surface-2 hover:text-text"
              >
                <X size={14} aria-hidden /> Discard <kbd className="text-caption">Esc</kbd>
              </button>
              <button
                type="button"
                onClick={accept}
                className="inline-flex h-8 items-center gap-1 rounded-input bg-accent px-2.5 text-small font-medium text-accent-fg"
              >
                <Check size={14} aria-hidden /> Apply
                <span className="inline-flex items-center text-caption opacity-80">
                  ⌘<CornerDownLeft size={11} aria-hidden />
                </span>
              </button>
            </span>
          </p>
          {[...phase.missing.map((m) => `Needs a fact from you: ${m}`), ...phase.warnings].map(
            (w) => (
              <p key={w} className="mt-2 flex items-start gap-2 text-small text-warning">
                <CircleAlert size={14} className="mt-0.5 shrink-0" aria-hidden />
                {w}
              </p>
            ),
          )}
        </div>
      )}

      {phase.kind === "message" && (
        <p
          role="status"
          className={cx(
            "mb-4 flex items-center gap-2 rounded-card border border-border px-3 py-2 text-small",
            phase.tone === "warning" ? "text-warning" : "text-muted",
          )}
        >
          {phase.text}
          <button
            type="button"
            onClick={clear}
            aria-label="Close"
            className="ml-auto text-muted hover:text-text"
          >
            <X size={14} aria-hidden />
          </button>
        </p>
      )}
    </>
  );
}

function BarButton({
  children,
  onClick,
  ...rest
}: {
  children: React.ReactNode;
  onClick: () => void;
  "aria-expanded"?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      {...rest}
      className="inline-flex h-8 items-center gap-1 rounded-input px-2 text-small whitespace-nowrap text-text hover:bg-surface-2"
    >
      {children}
    </button>
  );
}
