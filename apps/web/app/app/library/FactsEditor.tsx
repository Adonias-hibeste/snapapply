"use client";

import { useState, useTransition } from "react";
import { Lock, Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@applyvue/ui/Button";
import { useToast } from "@applyvue/ui/toast";
import { FACT_SECTIONS, SECTION_TITLES, type FactSection } from "@applyvue/core/library";
import type { StoredFact } from "@applyvue/db/v1/library";
import { deleteFact, saveFact, setFactStatus } from "@/lib/library/actions";
import { StatusPill } from "./StatusPill";

const input =
  "h-9 w-full rounded-card border border-border bg-surface px-3 text-body outline-none transition-colors placeholder:text-muted focus:border-accent";

// Example placeholders per section, so the form shows what a good fact looks like.
const HINTS: Record<FactSection, { grouping: string; label: string; value: string }> = {
  identity: { grouping: "", label: "Title", value: "Full-stack developer" },
  skills: { grouping: "Mobile", label: "", value: "Flutter" },
  experience: { grouping: "Company name", label: "Role", value: "Mobile developer, 2024 to 2025" },
  education: { grouping: "", label: "", value: "BSc Computer Engineering, 2025" },
  links: { grouping: "", label: "GitHub", value: "https://github.com/you" },
  rates: { grouping: "", label: "Hourly rate", value: "$40" },
  other: { grouping: "", label: "", value: "" },
};

function FactForm({
  fact,
  section: initialSection,
  onDone,
}: {
  fact?: StoredFact;
  section: FactSection;
  onDone: () => void;
}) {
  const [section, setSection] = useState<FactSection>(fact?.section ?? initialSection);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const hint = HINTS[section];

  return (
    <form
      // Submitted by hand so a refused save keeps what was typed.
      onSubmit={(e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        start(async () => {
          const result = await saveFact(form);
          if (result.ok) onDone();
          else setError(result.error);
        });
      }}
      className="grid gap-3 rounded-card border border-border bg-surface-2/40 p-3 sm:grid-cols-[10rem_1fr_1fr]"
    >
      {fact && <input type="hidden" name="id" value={fact.id} />}
      <input type="hidden" name="status" value={fact?.status ?? "ready"} />
      <label className="block">
        <span className="mb-1 block text-caption font-medium text-muted">Section</span>
        <select
          name="section"
          value={section}
          onChange={(e) => {
            setSection(e.target.value as FactSection);
          }}
          className={input}
        >
          {FACT_SECTIONS.map((s) => (
            <option key={s} value={s}>
              {SECTION_TITLES[s]}
            </option>
          ))}
        </select>
      </label>
      <label className="block">
        <span className="mb-1 block text-caption font-medium text-muted">Group (optional)</span>
        <input
          name="grouping"
          defaultValue={fact?.grouping}
          placeholder={hint.grouping || "None"}
          maxLength={80}
          className={input}
        />
      </label>
      <label className="block">
        <span className="mb-1 block text-caption font-medium text-muted">Label (optional)</span>
        <input
          name="label"
          defaultValue={fact?.label}
          placeholder={hint.label || "None"}
          maxLength={80}
          className={input}
        />
      </label>
      <label className="block sm:col-span-3">
        <span className="mb-1 block text-caption font-medium text-muted">Fact</span>
        <input
          name="value"
          required
          defaultValue={fact?.value}
          placeholder={hint.value}
          maxLength={1000}
          className={input}
          autoFocus
        />
      </label>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-3">
        <label className="flex items-center gap-2 text-small">
          <input
            type="checkbox"
            name="private"
            defaultChecked={fact?.isPrivate}
            className="size-4 accent-[var(--accent)]"
          />
          Private, never in drafts
        </label>
        <div className="ml-auto flex gap-2">
          <Button variant="ghost" onClick={onDone}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={pending}>
            {pending ? "Saving…" : fact ? "Save" : "Add fact"}
          </Button>
        </div>
        {error && (
          <p role="alert" className="w-full text-small text-danger">
            {error}
          </p>
        )}
      </div>
    </form>
  );
}

function FactRow({ fact }: { fact: StoredFact }) {
  const [editing, setEditing] = useState(false);
  const [pending, start] = useTransition();
  const toast = useToast();
  const run = (action: () => Promise<{ ok: boolean; error?: string }>, done: string) => {
    start(async () => {
      const result = await action();
      toast(result.ok ? done : (result.error ?? "Something went wrong."));
    });
  };

  if (editing) {
    return (
      <li>
        <FactForm
          fact={fact}
          section={fact.section}
          onDone={() => {
            setEditing(false);
          }}
        />
      </li>
    );
  }
  return (
    <li
      className={`group flex items-center gap-3 py-2 ${pending ? "opacity-50" : ""}`}
      aria-busy={pending}
    >
      <p className="min-w-0 flex-1 text-body">
        {fact.label && <span className="text-muted">{fact.label}: </span>}
        <span className="break-words">{fact.value}</span>
      </p>
      {fact.isPrivate && (
        <span className="flex items-center gap-1 text-caption text-muted" title="Never in drafts">
          <Lock size={12} aria-hidden /> Private
        </span>
      )}
      <button
        type="button"
        onClick={() => {
          const next = fact.status === "ready" ? "draft" : "ready";
          run(
            () => setFactStatus(fact.id, next),
            next === "ready" ? "Marked ready" : "Moved to draft",
          );
        }}
        title={
          fact.status === "ready"
            ? "Used in drafts. Click to stop using it."
            : "Not used yet. Click to mark it ready."
        }
      >
        <StatusPill status={fact.status} />
      </button>
      <div className="flex gap-1 opacity-100 sm:opacity-0 sm:transition-opacity sm:group-focus-within:opacity-100 sm:group-hover:opacity-100">
        <Button
          variant="ghost"
          icon={Pencil}
          aria-label={`Edit ${fact.label || fact.value}`}
          className="size-8 px-0"
          onClick={() => {
            setEditing(true);
          }}
        />
        <Button
          variant="ghost"
          icon={Trash2}
          aria-label={`Delete ${fact.label || fact.value}`}
          className="size-8 px-0"
          onClick={() => {
            if (confirm("Delete this fact? Drafts will stop using it.")) {
              run(() => deleteFact(fact.id), "Deleted");
            }
          }}
        />
      </div>
    </li>
  );
}

export function FactsEditor({ facts }: { facts: StoredFact[] }) {
  const [adding, setAdding] = useState<FactSection | null>(null);
  const sections = FACT_SECTIONS.filter(
    (s) => s !== "other" || facts.some((f) => f.section === "other"),
  );

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {sections.map((section) => {
        const inSection = facts.filter((f) => f.section === section);
        const groups = [...new Set(inSection.map((f) => f.grouping))];
        return (
          <section
            key={section}
            aria-label={SECTION_TITLES[section]}
            className="rounded-card border border-border bg-surface"
          >
            <header className="flex items-center justify-between gap-3 border-b border-border px-4 py-2.5">
              <h3 className="text-small font-semibold">{SECTION_TITLES[section]}</h3>
              <Button
                variant="ghost"
                icon={Plus}
                className="h-8"
                onClick={() => {
                  setAdding(section);
                }}
              >
                Add
              </Button>
            </header>
            <div className="px-4 py-2">
              {adding === section && (
                <div className="py-2">
                  <FactForm
                    section={section}
                    onDone={() => {
                      setAdding(null);
                    }}
                  />
                </div>
              )}
              {inSection.length === 0 && adding !== section && (
                <p className="py-2 text-small text-muted">Nothing here yet.</p>
              )}
              {groups.map((group) => (
                <div key={group || "-"}>
                  {group && (
                    <h4 className="pt-2 text-caption font-semibold tracking-wide text-muted uppercase">
                      {group}
                    </h4>
                  )}
                  <ul className="divide-y divide-border">
                    {inSection
                      .filter((f) => f.grouping === group)
                      .map((f) => (
                        <FactRow key={f.id} fact={f} />
                      ))}
                  </ul>
                </div>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
