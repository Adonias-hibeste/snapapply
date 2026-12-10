"use client";

import { EditorContent, useEditor, useEditorState, type JSONContent } from "@tiptap/react";
import {
  Bold,
  CircleAlert,
  Italic,
  List,
  ListOrdered,
  LoaderCircle,
  Mail,
  Redo2,
  RotateCw,
  Undo2,
} from "lucide-react";
import { useRouter } from "next/navigation";
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { cx } from "@applyvue/ui/cx";
import { docSchema, type Doc } from "@applyvue/core/documents";
import { prepareSend } from "@applyvue/core/send";
import { AiPreview } from "@applyvue/editor/aiEdit";
import { proposalExtensions } from "@applyvue/editor/extensions";
import { saveAiEdit, saveProposal, type SavedDoc } from "@/lib/documents/actions";
import { AiTools } from "./AiTools";
import { SendBar } from "./SendBar";

const NO_TOOLS = {
  bold: false,
  italic: false,
  bullet: false,
  ordered: false,
  undo: false,
  redo: false,
};

type Status = "saved" | "unsaved" | "saving" | "retrying" | "failed" | "conflict";

/** Typing pauses this long before a save. */
const SAVE_AFTER_MS = 1000;
/** Waits before retrying a failed save: 4 s, then doubling up to a minute. */
const RETRY_MS = 4000;
const MAX_RETRY_MS = 60_000;
/** Saves refresh the history at most this often. */
const HISTORY_REFRESH_MS = 10_000;

export interface ProposalEditorHandle {
  /** Saves anything not saved yet; resolves to the document's version, or null if it can't. */
  flush: () => Promise<number | null>;
}

/**
 * The proposal, editable, autosaved a second after typing stops. A save names the version it
 * started from, so another tab's newer text is never overwritten; the user is asked to reload.
 */
export const ProposalEditor = forwardRef<
  ProposalEditorHandle,
  { doc: SavedDoc; showSubject: boolean; channel: string; noteLimit: number; children?: ReactNode }
>(function ProposalEditor({ doc, showSubject, channel, noteLimit, children }, ref) {
  const router = useRouter();
  const [status, setStatus] = useState<Status>("saved");
  const [subject, setSubject] = useState(doc.subject ?? "");
  const [current, setCurrent] = useState<Doc>(doc.content);

  const version = useRef(doc.version);
  const dirty = useRef<boolean>(false);
  // A function, so TypeScript does not assume the value stays what it was before an await.
  const isDirty = () => dirty.current;
  const inFlight = useRef<Promise<number | null> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const conflict = useRef<boolean>(false);
  const failures = useRef(0);
  // After the editor closes, nothing is scheduled again (a pending save still finishes).
  const closed = useRef(false);
  const subjectRef = useRef(subject);
  const lastRefresh = useRef(Date.now());
  const saveRef = useRef<() => Promise<number | null>>(() => Promise.resolve(null));

  const editor = useEditor({
    extensions: [...proposalExtensions(), AiPreview],
    content: doc.content as JSONContent,
    immediatelyRender: false,
    editorProps: {
      attributes: {
        class: "proposal-editor",
        "aria-label": "Proposal text",
        "aria-multiline": "true",
        role: "textbox",
        spellcheck: "true",
      },
    },
    onUpdate: ({ editor: e }) => {
      const parsed = docSchema.safeParse(e.getJSON());
      if (parsed.success) setCurrent(parsed.data);
      changed();
    },
  });

  const save = useCallback(async (): Promise<number | null> => {
    if (!editor || conflict.current) return null;
    dirty.current = false;
    setStatus("saving");
    const result = await saveProposal(
      doc.id,
      version.current,
      subjectRef.current,
      JSON.stringify(editor.getJSON()),
    );
    if (result.ok) {
      failures.current = 0;
      version.current = result.version;
      if (Date.now() - lastRefresh.current > HISTORY_REFRESH_MS) {
        lastRefresh.current = Date.now();
        router.refresh();
      }
    } else if (result.conflict) {
      conflict.current = true;
      setStatus("conflict");
      return null;
    } else if (result.retry && !closed.current) {
      dirty.current = true;
      setStatus("retrying");
      const wait = Math.min(RETRY_MS * 2 ** failures.current, MAX_RETRY_MS);
      failures.current += 1;
      timer.current = setTimeout(() => void run(), wait);
      return null;
    } else {
      // Retrying cannot help; the next edit tries again.
      dirty.current = true;
      setStatus("failed");
      return null;
    }
    // Typing during the save: save again.
    if (isDirty()) {
      setStatus("unsaved");
      return run();
    }
    setStatus("saved");
    return version.current;
  }, [editor, doc.id, router]);
  saveRef.current = save;

  // One save at a time; a second call waits for the first.
  const run = (): Promise<number | null> => {
    clearTimeout(timer.current);
    if (inFlight.current)
      return inFlight.current.then(() => (dirty.current ? run() : version.current));
    if (!dirty.current) return Promise.resolve(version.current);
    const p = saveRef.current().finally(() => {
      inFlight.current = null;
    });
    inFlight.current = p;
    return p;
  };

  function changed() {
    if (conflict.current || closed.current) return;
    dirty.current = true;
    setStatus((s) => (s === "saving" ? s : "unsaved"));
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void run(), SAVE_AFTER_MS);
  }

  useImperativeHandle(ref, () => ({ flush: run }));

  // An accepted AI change is saved at once as its own history entry, after any save in flight.
  const saveAi = (label: string) => {
    if (!editor || conflict.current) return;
    clearTimeout(timer.current);
    dirty.current = false;
    const go = async (): Promise<number | null> => {
      setStatus("saving");
      const result = await saveAiEdit(
        doc.id,
        version.current,
        subjectRef.current,
        JSON.stringify(editor.getJSON()),
        label,
      );
      if (result.ok) {
        version.current = result.version;
        lastRefresh.current = Date.now();
        router.refresh();
        setStatus(isDirty() ? "unsaved" : "saved");
        return result.version;
      }
      if (result.conflict) {
        conflict.current = true;
        setStatus("conflict");
        return null;
      }
      // Saved as an ordinary edit instead, so the text is not lost.
      dirty.current = true;
      setStatus("unsaved");
      timer.current = setTimeout(() => void run(), SAVE_AFTER_MS);
      return null;
    };
    const p = (inFlight.current ?? Promise.resolve(null)).then(go).finally(() => {
      if (inFlight.current === p) inFlight.current = null;
    });
    inFlight.current = p;
  };
  const box = useRef<HTMLDivElement>(null);

  // Save when the tab is hidden, and warn before leaving with text not saved yet.
  useEffect(() => {
    // Development mounts twice; the second mount is open again.
    closed.current = false;
    const hidden = () => {
      if (document.visibilityState === "hidden") void run();
    };
    const leaving = (e: BeforeUnloadEvent) => {
      if (dirty.current || inFlight.current) e.preventDefault();
    };
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("beforeunload", leaving);
    return () => {
      document.removeEventListener("visibilitychange", hidden);
      window.removeEventListener("beforeunload", leaving);
      clearTimeout(timer.current);
      void run();
      closed.current = true;
    };
    // run only reads refs, so this is set up once.
  }, []);

  const active = useEditorState({
    editor,
    selector: ({
      editor: e,
    }): Record<"bold" | "italic" | "bullet" | "ordered" | "undo" | "redo", boolean> =>
      e
        ? {
            bold: e.isActive("bold"),
            italic: e.isActive("italic"),
            bullet: e.isActive("bulletList"),
            ordered: e.isActive("orderedList"),
            undo: e.can().undo(),
            redo: e.can().redo(),
          }
        : NO_TOOLS,
  });
  // Null before the editor exists. tsc sees that; typed lint reads Tiptap's types as non-null.
  // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-assertion
  const tools = (active as typeof active | null) ?? NO_TOOLS;

  const send = prepareSend(current, showSubject ? subject : null, channel, {
    connectionNoteLimit: noteLimit,
  });

  return (
    <section className="overflow-hidden rounded-card border border-border bg-surface">
      <header className="flex flex-wrap items-center gap-1 border-b border-border px-2 py-1.5">
        <Tool
          label="Bold"
          keys="⌘B"
          icon={Bold}
          pressed={tools.bold}
          onClick={() => editor?.chain().focus().toggleBold().run()}
        />
        <Tool
          label="Italic"
          keys="⌘I"
          icon={Italic}
          pressed={tools.italic}
          onClick={() => editor?.chain().focus().toggleItalic().run()}
        />
        <Tool
          label="Bulleted list"
          icon={List}
          pressed={tools.bullet}
          onClick={() => editor?.chain().focus().toggleBulletList().run()}
        />
        <Tool
          label="Numbered list"
          icon={ListOrdered}
          pressed={tools.ordered}
          onClick={() => editor?.chain().focus().toggleOrderedList().run()}
        />
        <span className="mx-1 h-5 w-px bg-border" aria-hidden />
        <Tool
          label="Undo"
          keys="⌘Z"
          icon={Undo2}
          disabled={!tools.undo}
          onClick={() => editor?.chain().focus().undo().run()}
        />
        <Tool
          label="Redo"
          keys="⇧⌘Z"
          icon={Redo2}
          disabled={!tools.redo}
          onClick={() => editor?.chain().focus().redo().run()}
        />
        <span className="ml-auto flex items-center gap-2">
          <SaveStatus status={status} />
        </span>
      </header>

      {status === "conflict" && (
        <p
          role="alert"
          className="flex flex-wrap items-center gap-2 border-b border-border bg-warning/10 px-4 py-2 text-small"
        >
          <CircleAlert size={16} className="text-warning" aria-hidden />
          Changed in another tab or window, so this one stopped saving.
          <button
            type="button"
            className="ml-auto inline-flex items-center gap-1 font-medium text-accent"
            onClick={() => {
              window.location.reload();
            }}
          >
            <RotateCw size={14} aria-hidden /> Reload
          </button>
        </p>
      )}

      <div className="px-5 py-5">
        {showSubject && (
          <label className="mb-4 flex items-center gap-2 border-b border-border pb-4 text-body">
            <Mail size={14} className="shrink-0 text-muted" aria-hidden />
            <span className="text-muted">Subject</span>
            <input
              value={subject}
              maxLength={300}
              onChange={(e) => {
                setSubject(e.target.value);
                subjectRef.current = e.target.value;
                changed();
              }}
              className="min-w-0 flex-1 bg-transparent font-medium outline-none"
            />
          </label>
        )}
        <div ref={box} className="relative">
          <AiTools editor={editor} box={box} onAccepted={saveAi} />
          <EditorContent editor={editor} />
        </div>
        <SendBar
          send={send}
          channel={channel}
          subject={showSubject ? subject : null}
          documentId={doc.id}
          flush={run}
        />
        {children}
      </div>
    </section>
  );
});

function Tool({
  label,
  keys,
  icon: Icon,
  pressed,
  disabled,
  onClick,
}: {
  label: string;
  keys?: string;
  icon: typeof Bold;
  pressed?: boolean | undefined;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      title={keys ? `${label} (${keys})` : label}
      aria-label={label}
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onClick}
      className={cx(
        "grid size-8 place-items-center rounded-input transition-colors disabled:opacity-40",
        pressed ? "bg-surface-2 text-text" : "text-muted hover:bg-surface-2 hover:text-text",
      )}
    >
      <Icon size={16} strokeWidth={1.75} aria-hidden />
    </button>
  );
}

function SaveStatus({ status }: { status: Status }) {
  const label = {
    saved: "Saved",
    unsaved: "Not saved yet",
    saving: "Saving…",
    retrying: "Couldn't save. Retrying…",
    failed: "Couldn't save this text",
    conflict: "Not saving",
  }[status];
  return (
    <span
      role="status"
      className={cx(
        "flex items-center gap-1.5 text-caption",
        status === "retrying" || status === "failed" || status === "conflict"
          ? "text-warning"
          : "text-muted",
      )}
    >
      {status === "saving" && <LoaderCircle size={12} className="animate-spin" aria-hidden />}
      {label}
    </span>
  );
}
