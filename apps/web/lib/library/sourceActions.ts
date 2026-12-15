"use server";

import { SLOW_DOWN, withinUserLimit } from "@/lib/security/rate";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { newKey } from "@applyvue/core/library";
import type { Database } from "@applyvue/db/v1/database.types";
import { projectColumns } from "@applyvue/db/v1/library";
import { requireUser } from "../auth/session";
import { field } from "../form";
import type { FormState } from "./actions";
import { clip, isSection, readLinks, splitList, splitTags } from "./forms";
import { requireWorkspace } from "./workspace";
import { DEMO_REFUSAL } from "@/lib/demo/guard";
import { demoSession } from "@/lib/demo/session";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_CV_BYTES = 5 * 1024 * 1024;
const MAX_TEXT = 20_000;

function refresh() {
  revalidatePath("/app/library", "layout");
}

// Adding sources -------------------------------------------------------------------------------

export async function addWebsite(_prev: FormState, form: FormData): Promise<FormState> {
  if (await demoSession()) return { status: "error", message: DEMO_REFUSAL };
  const raw = field(form, "url").trim();
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return { status: "error", message: "That doesn't look like a web address." };
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    return { status: "error", message: "Use an http or https address." };
  }
  const { supabase, workspaceId } = await requireWorkspace();
  if (!(await withinUserLimit(supabase, "user_import")))
    return { status: "error", message: SLOW_DOWN };
  const { error } = await supabase.from("knowledge_sources").insert({
    workspace_id: workspaceId,
    kind: "website",
    url: url.toString(),
    label: url.hostname.replace(/^www\./, ""),
  });
  if (error) return { status: "error", message: "Couldn't add the site. Try again." };
  refresh();
  return { status: "saved" };
}

export async function addText(_prev: FormState, form: FormData): Promise<FormState> {
  const body = field(form, "body").trim();
  if (body.length < 20) {
    return {
      status: "error",
      message: "Write a little more: what you built, for whom, the result.",
    };
  }
  if (body.length > MAX_TEXT) {
    return { status: "error", message: "That's too long. Paste up to 20,000 characters." };
  }
  const { supabase, workspaceId } = await requireWorkspace();
  if (!(await withinUserLimit(supabase, "user_import")))
    return { status: "error", message: SLOW_DOWN };
  const { error } = await supabase.from("knowledge_sources").insert({
    workspace_id: workspaceId,
    kind: "text",
    body,
    label: clip(field(form, "label"), 120) || clip(body.split("\n")[0] ?? "", 60),
  });
  if (error) return { status: "error", message: "Couldn't save that. Try again." };
  refresh();
  return { status: "saved" };
}

// A CV goes from the browser straight to storage, so it never passes through the app server
// (hosts cap request bodies at about 4.5 MB). The server picks the path, hands out a one-time
// upload link for it, and checks the stored file before it joins the library.

export async function startCvUpload(
  size: number,
): Promise<{ ok: true; id: string; url: string } | { ok: false; error: string }> {
  if (await demoSession()) return { ok: false, error: DEMO_REFUSAL };
  if (!Number.isFinite(size) || size <= 0) return { ok: false, error: "Choose your CV as a PDF." };
  if (size > MAX_CV_BYTES) return { ok: false, error: "The PDF must be under 5 MB." };
  const { supabase, workspaceId } = await requireWorkspace();
  const id = randomUUID();
  // The stored name never comes from the user's file name.
  const { data, error } = await supabase.storage
    .from("knowledge")
    .createSignedUploadUrl(`${workspaceId}/${id}/cv.pdf`);
  if (error) return { ok: false, error: "Couldn't start the upload. Try again." };
  return { ok: true, id, url: data.signedUrl };
}

export async function finishCvUpload(id: string, fileName: string): Promise<FormState> {
  if (!UUID.test(id)) return { status: "error", message: "Couldn't upload the PDF. Try again." };
  const { supabase, workspaceId } = await requireWorkspace();
  if (!(await withinUserLimit(supabase, "user_import")))
    return { status: "error", message: SLOW_DOWN };
  const path = `${workspaceId}/${id}/cv.pdf`;
  const { data: file } = await supabase.storage.from("knowledge").download(path);
  if (!file) return { status: "error", message: "Couldn't upload the PDF. Try again." };
  const head = new Uint8Array(await file.slice(0, 5).arrayBuffer());
  // Checked by content, not by the name or the type the browser reports.
  if (file.size > MAX_CV_BYTES || Buffer.from(head).toString("latin1") !== "%PDF-") {
    await supabase.storage.from("knowledge").remove([path]);
    return {
      status: "error",
      message: file.size > MAX_CV_BYTES ? "The PDF must be under 5 MB." : "That file is not a PDF.",
    };
  }
  const { error } = await supabase.from("knowledge_sources").insert({
    id,
    workspace_id: workspaceId,
    kind: "cv",
    storage_path: path,
    label: clip(fileName.replace(/\.pdf$/i, ""), 120) || "CV",
  });
  if (error) {
    await supabase.storage.from("knowledge").remove([path]);
    return { status: "error", message: "Couldn't save the CV. Try again." };
  }
  refresh();
  return { status: "saved" };
}

export async function readAgain(id: string): Promise<void> {
  if (!UUID.test(id)) return;
  const { supabase } = await requireUser();
  if (!(await withinUserLimit(supabase, "user_import"))) return;
  await supabase.from("knowledge_sources").update({ status: "pending" }).eq("id", id);
  refresh();
}

export async function deleteSource(id: string): Promise<void> {
  if (!UUID.test(id)) return;
  const { supabase } = await requireUser();
  const { data } = await supabase
    .from("knowledge_sources")
    .select("storage_path")
    .eq("id", id)
    .maybeSingle();
  if (data?.storage_path) await supabase.storage.from("knowledge").remove([data.storage_path]);
  // Its open suggestions go with it; accepted facts and projects stay.
  await supabase.from("knowledge_sources").delete().eq("id", id);
  refresh();
}

// Deciding on suggestions ----------------------------------------------------------------------

export type DecideResult = { ok: true; projectId?: string } | { ok: false; error: string };

type Payload = Record<string, unknown>;
const text = (p: Payload, key: string) => (typeof p[key] === "string" ? p[key] : "");
const list = (p: Payload, key: string) =>
  Array.isArray(p[key]) ? p[key].filter((v): v is string => typeof v === "string") : [];
const links = (p: Payload) => {
  const raw = Array.isArray(p.links) ? (p.links as Payload[]) : [];
  const parsed = readLinks(
    raw.map((l) => text(l, "label")),
    raw.map((l) => text(l, "url")),
  );
  return typeof parsed === "string" ? [] : parsed;
};

async function openSuggestion(id: string) {
  const { supabase, workspaceId } = await requireWorkspace();
  const { data } = await supabase
    .from("suggestions")
    .select("id, kind, payload, source_id, target_project_id, status")
    .eq("id", id)
    .maybeSingle();
  if (!data || data.status !== "open") return null;
  return { supabase, workspaceId, suggestion: data, payload: data.payload as Payload };
}

async function markDecided(
  supabase: Awaited<ReturnType<typeof requireWorkspace>>["supabase"],
  id: string,
  status: "accepted" | "dismissed",
) {
  await supabase
    .from("suggestions")
    .update({ status, decided_at: new Date().toISOString() })
    .eq("id", id);
}

/**
 * Accepting a fact adds it as ready: the user has just confirmed it. Accepting a new project adds
 * it as a draft and opens it, so the user checks it before drafts may use it. Accepting an update
 * fills in only the fields the project was missing.
 */
export async function acceptSuggestion(id: string): Promise<DecideResult> {
  if (!UUID.test(id)) return { ok: false, error: "That suggestion doesn't exist." };
  const open = await openSuggestion(id);
  if (!open) return { ok: false, error: "Already decided." };
  const { supabase, workspaceId, suggestion, payload } = open;

  if (suggestion.kind === "fact") {
    const section = text(payload, "section");
    const value = clip(text(payload, "value"), 1000);
    if (!isSection(section) || !value) return { ok: false, error: "This suggestion is broken." };
    const isPrivate = payload.isPrivate === true;
    const grouping = clip(text(payload, "grouping"), 80);
    const label = clip(text(payload, "label"), 80);
    const { data: existing } = await supabase
      .from("profile_facts")
      .select("key, position")
      .eq("workspace_id", workspaceId);
    const rows = existing ?? [];
    const { error } = await supabase.from("profile_facts").insert({
      workspace_id: workspaceId,
      key: newKey(
        isPrivate ? ["private", label || value] : [section, grouping, label || value],
        rows.map((r) => r.key),
      ),
      section,
      grouping,
      label,
      value,
      is_private: isPrivate,
      status: "ready",
      source_id: suggestion.source_id,
      position: Math.max(-1, ...rows.map((r) => r.position)) + 1,
    });
    if (error) return { ok: false, error: "Couldn't add it. Try again." };
    await markDecided(supabase, id, "accepted");
    refresh();
    return { ok: true };
  }

  if (suggestion.target_project_id) {
    const { data: project } = await supabase
      .from("portfolio_items")
      .select("built, problem, result, role, client, period, stack, tags, links")
      .eq("id", suggestion.target_project_id)
      .maybeSingle();
    if (!project) return { ok: false, error: "That project was deleted." };
    const patch: Database["public"]["Tables"]["portfolio_items"]["Update"] = {};
    const max = { built: 2000, problem: 2000, result: 2000, role: 120, client: 120, period: 60 };
    for (const key of ["built", "problem", "result", "role", "client", "period"] as const) {
      const value = clip(text(payload, key), max[key]);
      if (value && !project[key].trim()) patch[key] = value;
    }
    const stack = list(payload, "stack");
    if (stack.length) patch.stack = splitList([...project.stack, ...stack].join(","));
    const tags = list(payload, "tags");
    if (tags.length && project.tags.length === 0) patch.tags = splitTags(tags.join(","));
    const newLinks = links(payload);
    if (newLinks.length) {
      const current = Array.isArray(project.links) ? project.links : [];
      patch.links = [...current, ...newLinks.map(({ label, url }) => ({ label, url }))].slice(0, 8);
    }
    const { error } = await supabase
      .from("portfolio_items")
      .update(patch)
      .eq("id", suggestion.target_project_id);
    if (error) return { ok: false, error: "Couldn't update the project. Try again." };
    await markDecided(supabase, id, "accepted");
    refresh();
    return { ok: true, projectId: suggestion.target_project_id };
  }

  const title = clip(text(payload, "title"), 120);
  if (!title) return { ok: false, error: "This suggestion is broken." };
  const { data: existing } = await supabase
    .from("portfolio_items")
    .select("key")
    .eq("workspace_id", workspaceId);
  const keys = (existing ?? []).flatMap((r) => (r.key ? [r.key] : []));
  const { data, error } = await supabase
    .from("portfolio_items")
    .insert({
      workspace_id: workspaceId,
      position: keys.length,
      source_id: suggestion.source_id,
      ...projectColumns({
        key: newKey([title], keys),
        title,
        status: "draft",
        built: clip(text(payload, "built"), 2000),
        problem: clip(text(payload, "problem"), 2000),
        result: clip(text(payload, "result"), 2000),
        role: clip(text(payload, "role"), 120),
        client: clip(text(payload, "client"), 120),
        period: clip(text(payload, "period"), 60),
        stack: splitList(list(payload, "stack").join(",")),
        tags: splitTags(list(payload, "tags").join(",")),
        links: links(payload),
      }),
    })
    .select("id")
    .single();
  if (error) return { ok: false, error: "Couldn't add the project. Try again." };
  await markDecided(supabase, id, "accepted");
  refresh();
  return { ok: true, projectId: data.id };
}

export async function dismissSuggestion(id: string): Promise<DecideResult> {
  if (!UUID.test(id)) return { ok: false, error: "That suggestion doesn't exist." };
  const { supabase } = await requireUser();
  const { error } = await supabase
    .from("suggestions")
    .update({ status: "dismissed", decided_at: new Date().toISOString() })
    .eq("id", id)
    .eq("status", "open");
  if (error) return { ok: false, error: "Couldn't dismiss it. Try again." };
  refresh();
  return { ok: true };
}

/** Accepts every open fact suggestion from one source: a CV often lists twenty skills. */
export async function acceptAllFacts(sourceId: string): Promise<DecideResult> {
  if (!UUID.test(sourceId)) return { ok: false, error: "That source doesn't exist." };
  const { supabase } = await requireUser();
  const { data } = await supabase
    .from("suggestions")
    .select("id")
    .eq("source_id", sourceId)
    .eq("kind", "fact")
    .eq("status", "open");
  for (const row of data ?? []) {
    const result = await acceptSuggestion(row.id);
    if (!result.ok) return result;
  }
  return { ok: true };
}
