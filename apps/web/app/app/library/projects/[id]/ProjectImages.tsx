"use client";

import { startTransition, useActionState, useState, useTransition } from "react";
import { ArrowLeft, ImagePlus, Trash2 } from "lucide-react";
import { Card } from "@applyvue/ui/Card";
import type { FormState } from "@/lib/library/actions";
import { addImages, moveImageUp, removeImage } from "@/lib/library/portfolioActions";
import { shrinkImage, UPLOAD_BUDGET } from "@/lib/shrinkImage";

const MAX = 6;

function Tile({
  projectId,
  image,
  index,
}: {
  projectId: string;
  image: { path: string; url: string };
  index: number;
}) {
  const [pending, start] = useTransition();
  return (
    <li className="group relative">
      {/* A signed link to a private file: next/image would cache it past its expiry. */}
      <img
        src={image.url}
        alt={index === 0 ? "Cover image" : `Image ${String(index + 1)}`}
        className="aspect-[4/3] w-full rounded-card border border-border object-cover"
      />
      {index === 0 && (
        <span className="absolute top-2 left-2 rounded-full bg-surface/90 px-2 py-0.5 text-caption font-medium">
          Cover
        </span>
      )}
      <div className="absolute right-2 bottom-2 flex gap-1">
        {index > 0 && (
          <button
            type="button"
            aria-label="Move earlier"
            disabled={pending}
            className="grid size-8 place-items-center rounded-card bg-surface/90 text-muted hover:text-text"
            onClick={() => {
              start(() => moveImageUp(projectId, image.path));
            }}
          >
            <ArrowLeft size={16} strokeWidth={1.75} aria-hidden />
          </button>
        )}
        <button
          type="button"
          aria-label="Remove image"
          disabled={pending}
          className="grid size-8 place-items-center rounded-card bg-surface/90 text-muted hover:text-danger"
          onClick={() => {
            start(() => removeImage(projectId, image.path));
          }}
        >
          <Trash2 size={16} strokeWidth={1.75} aria-hidden />
        </button>
      </div>
    </li>
  );
}

export function ProjectImages({
  projectId,
  images,
}: {
  projectId: string;
  images: { path: string; url: string }[];
}) {
  const [state, run, pending] = useActionState<FormState, FormData>(
    addImages.bind(null, projectId),
    { status: "idle" },
  );
  const [preparing, setPreparing] = useState(false);
  const [tooBig, setTooBig] = useState(false);
  const room = MAX - images.length;

  return (
    <Card title="Images">
      <div className="flex flex-col gap-3">
        <p className="text-caption text-muted">
          Screenshots of the work. The first one is the cover. Location and camera details are
          removed.
        </p>
        {images.length > 0 && (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {images.map((image, i) => (
              <Tile key={image.path} projectId={projectId} image={image} index={i} />
            ))}
          </ul>
        )}
        {room > 0 && (
          <label className="flex h-16 cursor-pointer items-center justify-center gap-2 rounded-card border border-dashed border-border text-small text-muted transition-colors hover:border-muted focus-within:border-accent">
            <ImagePlus size={18} strokeWidth={1.75} aria-hidden />
            {pending || preparing ? "Uploading…" : `Add images (${String(room)} left)`}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              multiple
              className="sr-only"
              disabled={pending || preparing}
              onChange={(e) => {
                const picked = Array.from(e.target.files ?? []).slice(0, room);
                e.target.value = "";
                if (!picked.length) return;
                setPreparing(true);
                void Promise.all(picked.map(shrinkImage))
                  .then((small) => {
                    const over = small.reduce((n, f) => n + f.size, 0) > UPLOAD_BUDGET;
                    setTooBig(over);
                    if (over) return;
                    const data = new FormData();
                    for (const f of small) data.append("images", f);
                    startTransition(() => {
                      run(data);
                    });
                  })
                  .finally(() => {
                    setPreparing(false);
                  });
              }}
            />
          </label>
        )}
        {tooBig && (
          <p role="alert" className="text-small text-danger">
            Those images add up to more than 4 MB. Add fewer at a time.
          </p>
        )}
        {state.status === "error" && (
          <p role="alert" className="text-small text-danger">
            {state.message}
          </p>
        )}
        {room === 0 && <p className="text-caption text-muted">Six images is the limit.</p>}
      </div>
    </Card>
  );
}
