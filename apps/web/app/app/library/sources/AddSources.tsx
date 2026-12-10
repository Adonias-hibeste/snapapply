"use client";

import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import { FileText, Globe, PencilLine } from "lucide-react";
import { Button } from "@applyvue/ui/Button";
import { useToast } from "@applyvue/ui/toast";
import type { FormState } from "@/lib/library/actions";
import { addText, addWebsite, finishCvUpload, startCvUpload } from "@/lib/library/sourceActions";

const input =
  "w-full rounded-card border border-border bg-surface px-3 text-body outline-none transition-colors placeholder:text-muted focus:border-accent";

type Action = (prev: FormState, form: FormData) => Promise<FormState>;

/** A form that keeps its input when the server refuses it, and clears after success. */
function useSourceForm(action: Action, done: string) {
  const [state, run, pending] = useActionState<FormState, FormData>(action, { status: "idle" });
  const ref = useRef<HTMLFormElement>(null);
  const toast = useToast();
  useEffect(() => {
    if (state.status === "saved") {
      ref.current?.reset();
      toast(done);
    }
  }, [state, toast, done]);
  const onSubmit = (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    startTransition(() => {
      run(data);
    });
  };
  return { state, pending, ref, onSubmit };
}

/** Runs in the browser: gets an upload link, sends the PDF to storage, then has it checked. */
async function uploadCv(_prev: FormState, form: FormData): Promise<FormState> {
  const file = form.get("cv");
  if (!(file instanceof File) || file.size === 0) {
    return { status: "error", message: "Choose your CV as a PDF." };
  }
  const head = new Uint8Array(await file.slice(0, 5).arrayBuffer());
  if (String.fromCharCode(...head) !== "%PDF-") {
    return { status: "error", message: "That file is not a PDF." };
  }
  const start = await startCvUpload(file.size);
  if (!start.ok) return { status: "error", message: start.error };
  try {
    const res = await fetch(start.url, {
      method: "PUT",
      headers: { "content-type": "application/pdf", "x-upsert": "false" },
      body: file,
    });
    if (!res.ok) throw new Error(String(res.status));
  } catch {
    return {
      status: "error",
      message: "Couldn't upload the PDF. Check your connection and try again.",
    };
  }
  return finishCvUpload(start.id, file.name);
}

function Panel({
  icon: Icon,
  title,
  hint,
  children,
}: {
  icon: typeof Globe;
  title: string;
  hint: string;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3 rounded-card border border-border bg-surface p-4">
      <div className="flex items-start gap-3">
        <span className="grid size-8 shrink-0 place-items-center rounded-card bg-surface-2 text-muted">
          <Icon size={16} strokeWidth={1.75} aria-hidden />
        </span>
        <div>
          <h2 className="text-small font-semibold">{title}</h2>
          <p className="text-caption text-muted">{hint}</p>
        </div>
      </div>
      {children}
    </section>
  );
}

function Message({ state }: { state: FormState }) {
  if (state.status !== "error") return null;
  return (
    <p role="alert" className="text-small text-danger">
      {state.message}
    </p>
  );
}

export function AddSources() {
  const cv = useSourceForm(uploadCv, "CV added. Reading it now.");
  const site = useSourceForm(addWebsite, "Site added. Reading it now.");
  const note = useSourceForm(addText, "Saved. Reading it now.");
  const [fileName, setFileName] = useState("");

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <Panel icon={FileText} title="Your CV" hint="A PDF with text, up to 5 MB. Kept private.">
        <form ref={cv.ref} onSubmit={cv.onSubmit} className="flex flex-col gap-3">
          <label className="flex h-10 cursor-pointer items-center gap-2 rounded-card border border-dashed border-border px-3 text-small text-muted transition-colors hover:border-muted focus-within:border-accent">
            <input
              type="file"
              name="cv"
              accept="application/pdf,.pdf"
              required
              className="sr-only"
              onChange={(e) => {
                setFileName(e.target.files?.[0]?.name ?? "");
              }}
            />
            <span className="truncate">{fileName || "Choose a PDF"}</span>
          </label>
          <Button type="submit" variant="primary" disabled={cv.pending}>
            {cv.pending ? "Uploading…" : "Read my CV"}
          </Button>
          <Message state={cv.state} />
        </form>
      </Panel>

      <Panel
        icon={Globe}
        title="Your website"
        hint="Your portfolio. Project pages on the same site are read too."
      >
        <form ref={site.ref} onSubmit={site.onSubmit} className="flex flex-col gap-3">
          <input
            name="url"
            required
            inputMode="url"
            aria-label="Website address"
            placeholder="yourname.dev"
            className={`${input} h-10`}
          />
          <Button type="submit" variant="primary" disabled={site.pending}>
            {site.pending ? "Adding…" : "Read my site"}
          </Button>
          <Message state={site.state} />
        </form>
      </Panel>

      <Panel
        icon={PencilLine}
        title="A new project"
        hint="A few lines, a README or a case study. Paste it as it is."
      >
        <form ref={note.ref} onSubmit={note.onSubmit} className="flex flex-col gap-3">
          <textarea
            name="body"
            required
            rows={3}
            maxLength={20000}
            aria-label="Project description"
            placeholder="Built a booking app for a salon chain in Flutter and Supabase. 3 salons use it daily."
            className={`${input} py-2`}
          />
          <Button type="submit" variant="primary" disabled={note.pending}>
            {note.pending ? "Saving…" : "Read this"}
          </Button>
          <Message state={note.state} />
        </form>
      </Panel>
    </div>
  );
}
