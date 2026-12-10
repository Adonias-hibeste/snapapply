import { ExternalLink } from "lucide-react";
import { Card } from "@applyvue/ui/Card";

export interface CaptureInputs {
  text: string | null;
  url: string | null;
  /** Short-lived links to the private screenshots. */
  images: string[];
}

/** What the user gave, next to the fields, so they can check one against the other. */
export function Inputs({ inputs }: { inputs: CaptureInputs }) {
  if (!inputs.text && !inputs.url && inputs.images.length === 0) return null;
  return (
    <Card title="What you gave">
      <div className="flex flex-col gap-3">
        {inputs.images.length > 0 && (
          <ul className="flex gap-2 overflow-x-auto">
            {inputs.images.map((src, i) => (
              <li key={src} className="shrink-0">
                <a href={src} target="_blank" rel="noreferrer noopener">
                  {/* A signed link to a private file: next/image would cache it past its expiry. */}
                  <img
                    src={src}
                    alt={`Screenshot ${String(i + 1)}`}
                    className="h-40 w-auto rounded-card border border-border object-contain"
                  />
                </a>
              </li>
            ))}
          </ul>
        )}
        {inputs.url && (
          <a
            href={inputs.url}
            target="_blank"
            rel="noreferrer noopener nofollow"
            className="inline-flex w-fit items-center gap-1.5 text-small text-accent hover:underline"
          >
            <ExternalLink size={14} strokeWidth={1.75} aria-hidden />
            {new URL(inputs.url).hostname.replace(/^www\./, "")}
          </a>
        )}
        {inputs.text && (
          <details className="text-small">
            <summary className="cursor-pointer text-muted">The pasted post</summary>
            <p className="mt-2 max-h-80 overflow-y-auto whitespace-pre-wrap">{inputs.text}</p>
          </details>
        )}
      </div>
    </Card>
  );
}
