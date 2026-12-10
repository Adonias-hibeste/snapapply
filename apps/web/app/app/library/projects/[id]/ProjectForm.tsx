"use client";

import { startTransition, useActionState, useEffect, useState, useTransition } from "react";
import { Plus, Trash2, X } from "lucide-react";
import { Button } from "@applyvue/ui/Button";
import { useToast } from "@applyvue/ui/toast";
import { GAP_LABELS, projectGaps } from "@applyvue/core/library";
import type { StoredProject } from "@applyvue/db/v1/library";
import { deleteProject, saveProject, type FormState } from "@/lib/library/actions";

const input =
  "w-full rounded-card border border-border bg-surface px-3 text-body outline-none transition-colors placeholder:text-muted focus:border-accent";

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-small font-medium">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-caption text-muted">{hint}</span>}
    </label>
  );
}

export function ProjectForm({
  project,
  justAdded,
}: {
  project: StoredProject | null;
  justAdded: boolean;
}) {
  const [state, save, pending] = useActionState<FormState, FormData>(saveProject, {
    status: "idle",
  });
  const [links, setLinks] = useState(
    project?.links.length ? project.links : [{ label: "", url: "" }],
  );
  const [deleting, startDelete] = useTransition();
  const toast = useToast();

  useEffect(() => {
    if (state.status === "saved") toast("Saved");
  }, [state, toast]);
  useEffect(() => {
    if (justAdded) toast("Project added");
  }, [justAdded, toast]);

  const gaps = project ? projectGaps(project) : [];

  return (
    <form
      // Submitted by hand rather than through `action`, so a refused save keeps what was typed
      // (React resets a form after its action runs).
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => {
          save(data);
        });
      }}
      className="flex flex-col gap-6"
    >
      {project && <input type="hidden" name="id" value={project.id} />}

      {gaps.length > 0 && (
        <p className="rounded-card border border-warning/40 bg-warning/10 px-4 py-3 text-small">
          Drafts get stronger with {gaps.map((g) => GAP_LABELS[g]).join(", ")}.
        </p>
      )}

      <section className="flex flex-col gap-4 rounded-card border border-border bg-surface p-4">
        <Field label="Project name">
          <input
            name="title"
            required
            maxLength={120}
            defaultValue={project?.title}
            placeholder="LeadDesk"
            className={`${input} h-10`}
          />
        </Field>
        <Field
          label="What you built"
          hint="One or two sentences. This is the line drafts lean on most."
        >
          <textarea
            name="built"
            rows={3}
            maxLength={2000}
            defaultValue={project?.built}
            placeholder="A WhatsApp sales agent and shared inbox for real-estate teams"
            className={`${input} py-2`}
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="The problem" hint="What was hard or broken before.">
            <textarea
              name="problem"
              rows={3}
              maxLength={2000}
              defaultValue={project?.problem}
              placeholder="Agents missed leads that messaged after hours"
              className={`${input} py-2`}
            />
          </Field>
          <Field label="The result" hint="Only what you can show: users, numbers, a quote.">
            <textarea
              name="result"
              rows={3}
              maxLength={2000}
              defaultValue={project?.result}
              placeholder="Replies within a minute, day and night"
              className={`${input} py-2`}
            />
          </Field>
        </div>
      </section>

      <section className="grid gap-4 rounded-card border border-border bg-surface p-4 sm:grid-cols-3">
        <Field label="Your role">
          <input
            name="role"
            maxLength={120}
            defaultValue={project?.role}
            placeholder="Solo developer"
            className={`${input} h-10`}
          />
        </Field>
        <Field label="Client or type">
          <input
            name="client"
            maxLength={120}
            defaultValue={project?.client}
            placeholder="Real-estate startup"
            className={`${input} h-10`}
          />
        </Field>
        <Field label="When">
          <input
            name="period"
            maxLength={60}
            defaultValue={project?.period}
            placeholder="2025"
            className={`${input} h-10`}
          />
        </Field>
        <div className="sm:col-span-3">
          <Field label="Stack" hint="Comma separated.">
            <input
              name="stack"
              defaultValue={project?.stack.join(", ")}
              placeholder="Next.js, Supabase, OpenAI"
              className={`${input} h-10`}
            />
          </Field>
        </div>
        <div className="sm:col-span-3">
          <Field label="Tags" hint="Words a matching job post would use. Comma separated.">
            <input
              name="tags"
              defaultValue={project?.tags.join(", ")}
              placeholder="ai-agent, whatsapp, real-estate"
              className={`${input} h-10`}
            />
          </Field>
        </div>
      </section>

      <section className="flex flex-col gap-3 rounded-card border border-border bg-surface p-4">
        <div>
          <h2 className="text-small font-medium">Links</h2>
          <p className="text-caption text-muted">
            Live app, store page, repository or case study. Drafts only link to what is here.
          </p>
        </div>
        {links.map((link, i) => (
          <div key={i} className="flex gap-2">
            <input
              name="linkLabel"
              aria-label={`Link ${String(i + 1)} name`}
              defaultValue={link.label}
              placeholder="Demo"
              maxLength={40}
              className={`${input} h-10 w-32 shrink-0`}
            />
            <input
              name="linkUrl"
              aria-label={`Link ${String(i + 1)} address`}
              type="url"
              defaultValue={link.url}
              placeholder="https://"
              className={`${input} h-10`}
            />
            <Button
              variant="ghost"
              icon={X}
              aria-label={`Remove link ${String(i + 1)}`}
              className="size-10 shrink-0 px-0"
              onClick={() => {
                setLinks((all) => all.filter((_, j) => j !== i));
              }}
            />
          </div>
        ))}
        {links.length < 8 && (
          <Button
            variant="ghost"
            icon={Plus}
            className="self-start"
            onClick={() => {
              setLinks((all) => [...all, { label: "", url: "" }]);
            }}
          >
            Add link
          </Button>
        )}
      </section>

      <section className="flex flex-col gap-3 rounded-card border border-border bg-surface p-4">
        <fieldset>
          <legend className="text-small font-medium">Use in drafts</legend>
          <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:gap-6">
            <label className="flex items-start gap-2 text-small">
              <input
                type="radio"
                name="status"
                value="ready"
                defaultChecked={project?.status === "ready"}
                className="mt-0.5 size-4 accent-[var(--accent)]"
              />
              <span>
                <span className="font-medium">Ready</span>
                <span className="block text-muted">Everything here is true and can be quoted.</span>
              </span>
            </label>
            <label className="flex items-start gap-2 text-small">
              <input
                type="radio"
                name="status"
                value="draft"
                defaultChecked={project?.status !== "ready"}
                className="mt-0.5 size-4 accent-[var(--accent)]"
              />
              <span>
                <span className="font-medium">Draft</span>
                <span className="block text-muted">Kept here, not used yet.</span>
              </span>
            </label>
          </div>
        </fieldset>
      </section>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="primary" disabled={pending}>
          {pending ? "Saving…" : project ? "Save project" : "Add project"}
        </Button>
        {state.status === "error" && (
          <p role="alert" className="text-small text-danger">
            {state.message}
          </p>
        )}
        {project && (
          <Button
            variant="ghost"
            icon={Trash2}
            className="ml-auto text-danger"
            disabled={deleting}
            onClick={() => {
              if (confirm(`Delete ${project.title}? Drafts will stop using it.`)) {
                startDelete(() => deleteProject(project.id));
              }
            }}
          >
            Delete
          </Button>
        )}
      </div>
    </form>
  );
}
