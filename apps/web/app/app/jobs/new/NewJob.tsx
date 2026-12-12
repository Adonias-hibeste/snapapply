"use client";

import { PlansLink } from "@/components/PlansLink";
import { startTransition, useActionState, useState } from "react";
import { ImagePlus, X } from "lucide-react";
import { Button } from "@applyvue/ui/Button";
import { captureJob, type CaptureState } from "@/lib/capture/actions";
import { shrinkImage, UPLOAD_BUDGET } from "@/lib/shrinkImage";

const input =
  "w-full rounded-card border border-border bg-surface px-3 text-body outline-none transition-colors placeholder:text-muted focus:border-accent";
const MAX_IMAGES = 8;

export function NewJob() {
  const [state, run, pending] = useActionState<CaptureState, FormData>(captureJob, {
    status: "idle",
  });
  const [files, setFiles] = useState<File[]>([]);
  const [preparing, setPreparing] = useState(false);
  const total = files.reduce((n, f) => n + f.size, 0);
  const tooBig = total > UPLOAD_BUDGET;

  const add = (list: FileList | null) => {
    if (!list) return;
    const picked = Array.from(list)
      .filter((f) => f.type.startsWith("image/"))
      .slice(0, MAX_IMAGES - files.length);
    if (!picked.length) return;
    setPreparing(true);
    void Promise.all(picked.map(shrinkImage))
      .then((small) => {
        setFiles((current) => [...current, ...small].slice(0, MAX_IMAGES));
      })
      .finally(() => {
        setPreparing(false);
      });
  };

  const onSubmit = (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    data.delete("images");
    for (const file of files) data.append("images", file);
    startTransition(() => {
      run(data);
    });
  };

  return (
    <form
      onSubmit={onSubmit}
      className="flex flex-col gap-4"
      onPaste={(e) => {
        // A screenshot pasted anywhere on the form is added to the list.
        if (e.clipboardData.files.length) {
          e.preventDefault();
          add(e.clipboardData.files);
        }
      }}
    >
      <label className="flex flex-col gap-1.5">
        <span className="text-small font-medium">The post</span>
        <textarea
          name="text"
          rows={9}
          maxLength={30000}
          placeholder="Paste the whole post: title, company, what they ask for, how to apply."
          className={`${input} py-2`}
        />
      </label>

      <label className="flex flex-col gap-1.5">
        <span className="text-small font-medium">
          Link <span className="font-normal text-muted">(optional)</span>
        </span>
        <input
          name="url"
          inputMode="url"
          placeholder="https://company.com/careers/flutter-developer"
          className={`${input} h-10`}
        />
        <span className="text-caption text-muted">
          LinkedIn and Upwork pages need a sign-in, so paste their text or add a screenshot.
        </span>
      </label>

      <div className="flex flex-col gap-1.5">
        <span className="text-small font-medium">
          Screenshots <span className="font-normal text-muted">(up to 8, PNG, JPEG or WebP)</span>
        </span>
        <label
          className="flex h-20 cursor-pointer items-center justify-center gap-2 rounded-card border border-dashed border-border text-small text-muted transition-colors hover:border-muted focus-within:border-accent"
          onDragOver={(e) => {
            e.preventDefault();
          }}
          onDrop={(e) => {
            e.preventDefault();
            add(e.dataTransfer.files);
          }}
        >
          <ImagePlus size={18} strokeWidth={1.75} aria-hidden />
          Drop, paste or choose images
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            multiple
            className="sr-only"
            onChange={(e) => {
              add(e.target.files);
              e.target.value = "";
            }}
          />
        </label>
        {preparing && <p className="text-caption text-muted">Preparing images…</p>}
        {tooBig && (
          <p role="alert" className="text-caption text-danger">
            These images add up to more than 4 MB. Remove one or use smaller screenshots.
          </p>
        )}
        {files.length > 0 && (
          <ul className="flex flex-col gap-1">
            {files.map((file, i) => (
              <li
                key={`${file.name}-${String(i)}`}
                className="flex items-center gap-2 rounded-card bg-surface-2 px-3 py-1.5 text-small"
              >
                <span className="min-w-0 flex-1 truncate">{file.name || "Pasted image"}</span>
                <span className="text-caption text-muted">
                  {(file.size / 1024 / 1024).toFixed(1)} MB
                </span>
                <button
                  type="button"
                  aria-label={`Remove ${file.name || "image"}`}
                  className="text-muted hover:text-text"
                  onClick={() => {
                    setFiles((current) => current.filter((_, k) => k !== i));
                  }}
                >
                  <X size={16} strokeWidth={1.75} aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {state.status === "error" && (
        <p role="alert" className="text-small text-danger">
          {state.message} {state.upgrade && <PlansLink />}
        </p>
      )}
      <Button
        type="submit"
        variant="primary"
        disabled={pending || preparing || tooBig}
        className="self-start"
      >
        {pending ? "Sending…" : "Read this job"}
      </Button>
    </form>
  );
}
