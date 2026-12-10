"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Lock, Quote, X } from "lucide-react";
import { Button } from "@applyvue/ui/Button";
import { useToast } from "@applyvue/ui/toast";
import { SECTION_TITLES, type FactSection } from "@applyvue/core/library";
import {
  acceptAllFacts,
  acceptSuggestion,
  dismissSuggestion,
  type DecideResult,
} from "@/lib/library/sourceActions";

export interface SuggestionView {
  id: string;
  kind: "project" | "fact";
  payload: Record<string, unknown>;
  evidence: string;
  sourceId: string;
  sourceLabel: string;
  targetTitle: string | null;
}

const str = (p: Record<string, unknown>, key: string) => (typeof p[key] === "string" ? p[key] : "");
const strs = (p: Record<string, unknown>, key: string) =>
  Array.isArray(p[key]) ? p[key].filter((v): v is string => typeof v === "string") : [];

const FIELD_NAMES: Record<string, string> = {
  built: "what you built",
  problem: "the problem",
  result: "the result",
  role: "your role",
  client: "the client",
  period: "when",
  stack: "stack",
  tags: "tags",
  links: "links",
};

function Evidence({ text, source }: { text: string; source: string }) {
  if (!text) return null;
  return (
    <blockquote className="flex gap-2 rounded-card bg-surface-2 px-3 py-2 text-caption text-muted">
      <Quote size={12} className="mt-0.5 shrink-0" aria-hidden />
      <span>
        <span className="sr-only">From {source}: </span>
        {text}
      </span>
    </blockquote>
  );
}

function useDecide() {
  const [pending, start] = useTransition();
  const toast = useToast();
  const router = useRouter();
  const decide = (run: () => Promise<DecideResult>, done: string, open = false) => {
    start(async () => {
      const result = await run();
      if (!result.ok) {
        toast(result.error);
        return;
      }
      toast(done);
      if (open && result.projectId) router.push(`/app/library/projects/${result.projectId}`);
    });
  };
  return { pending, decide };
}

function ProjectCard({ item }: { item: SuggestionView }) {
  const { pending, decide } = useDecide();
  const p = item.payload;
  const update = item.targetTitle !== null;
  const filled = Object.keys(p).filter((k) => k in FIELD_NAMES);
  return (
    <li
      className={`flex flex-col gap-3 rounded-card border border-border bg-surface p-4 ${pending ? "opacity-50" : ""}`}
    >
      <div>
        <p className="text-caption text-muted">
          {update ? "Fill in a project" : "New project"} · from {item.sourceLabel}
        </p>
        <h3 className="font-semibold">{update ? item.targetTitle : str(p, "title")}</h3>
      </div>
      {update ? (
        <p className="text-small">Adds {filled.map((k) => FIELD_NAMES[k]).join(", ")}.</p>
      ) : (
        <dl className="grid gap-1 text-small">
          {(["built", "problem", "result"] as const).map((k) =>
            str(p, k) ? (
              <div key={k}>
                <dt className="inline text-muted">{FIELD_NAMES[k]}: </dt>
                <dd className="inline">{str(p, k)}</dd>
              </div>
            ) : null,
          )}
          {strs(p, "stack").length > 0 && (
            <div>
              <dt className="inline text-muted">stack: </dt>
              <dd className="inline">{strs(p, "stack").join(", ")}</dd>
            </div>
          )}
        </dl>
      )}
      <Evidence text={item.evidence} source={item.sourceLabel} />
      <div className="flex flex-wrap gap-2">
        <Button
          variant="primary"
          icon={Check}
          disabled={pending}
          onClick={() => {
            decide(
              () => acceptSuggestion(item.id),
              update ? "Project filled in" : "Added as a draft. Check it, then mark it ready.",
              !update,
            );
          }}
        >
          {update ? "Fill in" : "Add as draft"}
        </Button>
        <Button
          variant="ghost"
          icon={X}
          disabled={pending}
          onClick={() => {
            decide(() => dismissSuggestion(item.id), "Dismissed");
          }}
        >
          Dismiss
        </Button>
      </div>
    </li>
  );
}

function FactRow({ item }: { item: SuggestionView }) {
  const { pending, decide } = useDecide();
  const p = item.payload;
  const section = str(p, "section") as FactSection;
  const label = str(p, "label");
  return (
    <li className={`flex items-start gap-3 py-2.5 ${pending ? "opacity-50" : ""}`}>
      <div className="min-w-0 flex-1">
        <p className="text-body">
          {label && <span className="text-muted">{label}: </span>}
          {str(p, "value")}
          {p.isPrivate === true && (
            <span className="ml-2 inline-flex items-center gap-1 text-caption text-muted">
              <Lock size={11} aria-hidden /> Private
            </span>
          )}
        </p>
        <p className="text-caption text-muted">
          {SECTION_TITLES[section]}
          {str(p, "grouping") && ` › ${str(p, "grouping")}`}
          {item.evidence && <span title={item.evidence}> · “{item.evidence.slice(0, 80)}”</span>}
        </p>
      </div>
      <Button
        variant="ghost"
        icon={Check}
        aria-label={`Accept ${str(p, "value")}`}
        disabled={pending}
        className="size-8 px-0 text-success"
        onClick={() => {
          decide(() => acceptSuggestion(item.id), "Added");
        }}
      />
      <Button
        variant="ghost"
        icon={X}
        aria-label={`Dismiss ${str(p, "value")}`}
        disabled={pending}
        className="size-8 px-0"
        onClick={() => {
          decide(() => dismissSuggestion(item.id), "Dismissed");
        }}
      />
    </li>
  );
}

export function Suggestions({ items }: { items: SuggestionView[] }) {
  const { pending, decide } = useDecide();
  const projects = items.filter((i) => i.kind === "project");
  const facts = items.filter((i) => i.kind === "fact");
  const bySource = [...new Set(facts.map((f) => f.sourceId))];

  return (
    <section aria-labelledby="suggestions-heading" className="flex flex-col gap-4">
      <div>
        <h2 id="suggestions-heading" className="text-heading font-semibold">
          To review
        </h2>
        <p className="text-small text-muted">
          Each one shows the line it came from. Accept what is true, dismiss the rest.
        </p>
      </div>

      {projects.length > 0 && (
        <ul className="grid gap-3 sm:grid-cols-2">
          {projects.map((item) => (
            <ProjectCard key={item.id} item={item} />
          ))}
        </ul>
      )}

      {bySource.map((sourceId) => {
        const group = facts.filter((f) => f.sourceId === sourceId);
        return (
          <div key={sourceId} className="rounded-card border border-border bg-surface">
            <header className="flex items-center justify-between gap-3 border-b border-border px-4 py-2.5">
              <h3 className="text-small font-semibold">
                {group.length} {group.length === 1 ? "fact" : "facts"} from {group[0]?.sourceLabel}
              </h3>
              {group.length > 1 && (
                <Button
                  variant="ghost"
                  icon={Check}
                  disabled={pending}
                  onClick={() => {
                    decide(() => acceptAllFacts(sourceId), "All added");
                  }}
                >
                  Accept all
                </Button>
              )}
            </header>
            <ul className="divide-y divide-border px-4">
              {group.map((item) => (
                <FactRow key={item.id} item={item} />
              ))}
            </ul>
          </div>
        );
      })}
    </section>
  );
}
