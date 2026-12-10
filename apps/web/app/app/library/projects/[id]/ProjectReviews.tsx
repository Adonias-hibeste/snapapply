"use client";

import { startTransition, useActionState, useEffect, useRef, useTransition } from "react";
import { ExternalLink, Quote, Trash2 } from "lucide-react";
import { Button } from "@applyvue/ui/Button";
import { Card } from "@applyvue/ui/Card";
import type { FormState } from "@/lib/library/actions";
import { addReview, deleteReview } from "@/lib/library/portfolioActions";

const input =
  "w-full rounded-card border border-border bg-surface px-3 text-body outline-none transition-colors placeholder:text-muted focus:border-accent";

export interface Review {
  id: string;
  author: string;
  authorTitle: string | null;
  body: string;
  source: string;
}

function Remove({ projectId, id }: { projectId: string; id: string }) {
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      aria-label="Remove review"
      disabled={pending}
      className="text-muted hover:text-danger"
      onClick={() => {
        start(() => deleteReview(projectId, id));
      }}
    >
      <Trash2 size={16} strokeWidth={1.75} aria-hidden />
    </button>
  );
}

export function ProjectReviews({ projectId, reviews }: { projectId: string; reviews: Review[] }) {
  const [state, run, pending] = useActionState<FormState, FormData>(
    addReview.bind(null, projectId),
    { status: "idle" },
  );
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.status === "saved") ref.current?.reset();
  }, [state]);

  return (
    <Card title="Reviews">
      <div className="flex flex-col gap-4">
        <p className="text-caption text-muted">
          Only real reviews, word for word, with the link where anyone can read them (Upwork,
          LinkedIn, Google, the client&apos;s site).
        </p>
        {reviews.length > 0 && (
          <ul className="flex flex-col gap-3">
            {reviews.map((r) => (
              <li key={r.id} className="flex gap-3 rounded-card border border-border p-3">
                <Quote
                  size={16}
                  strokeWidth={1.75}
                  className="mt-0.5 shrink-0 text-muted"
                  aria-hidden
                />
                <div className="min-w-0 flex-1">
                  <p className="text-small whitespace-pre-wrap">{r.body}</p>
                  <p className="mt-1 text-caption text-muted">
                    {r.author}
                    {r.authorTitle ? `, ${r.authorTitle}` : ""} ·{" "}
                    <a
                      href={r.source}
                      target="_blank"
                      rel="noreferrer noopener nofollow"
                      className="inline-flex items-center gap-1 text-accent hover:underline"
                    >
                      {new URL(r.source).hostname.replace(/^www\./, "")}
                      <ExternalLink size={12} strokeWidth={1.75} aria-hidden />
                    </a>
                  </p>
                </div>
                <Remove projectId={projectId} id={r.id} />
              </li>
            ))}
          </ul>
        )}
        <form
          ref={ref}
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            startTransition(() => {
              run(data);
            });
          }}
        >
          <textarea
            name="body"
            required
            rows={3}
            maxLength={5000}
            aria-label="What they wrote"
            placeholder="What the client wrote, word for word."
            className={`${input} py-2`}
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <input
              name="author"
              required
              maxLength={120}
              aria-label="Who wrote it"
              placeholder="Who wrote it"
              className={`${input} h-10`}
            />
            <input
              name="authorTitle"
              maxLength={120}
              aria-label="Their role"
              placeholder="Their role (optional)"
              className={`${input} h-10`}
            />
          </div>
          <input
            name="source"
            required
            inputMode="url"
            aria-label="Link to the review"
            placeholder="https://www.upwork.com/freelancers/…"
            className={`${input} h-10`}
          />
          {state.status === "error" && (
            <p role="alert" className="text-small text-danger">
              {state.message}
            </p>
          )}
          <Button type="submit" disabled={pending} className="self-start">
            {pending ? "Saving…" : "Add review"}
          </Button>
        </form>
      </div>
    </Card>
  );
}
