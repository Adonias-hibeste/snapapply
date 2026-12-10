"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { newKey } from "@applyvue/core/library";
import { requireUser } from "../auth/session";
import { requireWorkspace as workspace } from "./workspace";
import { field } from "../form";
import { clip, isSection, LIMITS, readLinks, splitList, splitTags } from "./forms";

export type FormState = {
  status: "idle" | "saved" | "error";
  message?: string;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function refresh() {
  revalidatePath("/app/library", "layout");
}

// Projects -------------------------------------------------------------------------------------

export async function saveProject(_prev: FormState, form: FormData): Promise<FormState> {
  const id = field(form, "id");
  const title = clip(field(form, "title"), LIMITS.title);
  const built = clip(field(form, "built"), LIMITS.long);
  const ready = field(form, "status") === "ready";
  if (!title) return { status: "error", message: "Give the project a name." };
  if (ready && !built) {
    return {
      status: "error",
      message: "Say what you built before marking it ready. Drafts lean on that line.",
    };
  }
  const links = readLinks(form.getAll("linkLabel").map(String), form.getAll("linkUrl").map(String));
  if (typeof links === "string") return { status: "error", message: links };

  const values = {
    title,
    built,
    status: ready ? ("ready" as const) : ("draft" as const),
    problem: clip(field(form, "problem"), LIMITS.long),
    result: clip(field(form, "result"), LIMITS.long),
    role: clip(field(form, "role"), LIMITS.short),
    client: clip(field(form, "client"), LIMITS.short),
    period: clip(field(form, "period"), LIMITS.period),
    stack: splitList(field(form, "stack")),
    tags: splitTags(field(form, "tags")),
    // Plain objects, so they store as JSON.
    links: links.map(({ label, url }) => ({ label, url })),
  };

  const { supabase, workspaceId } = await workspace();
  if (id) {
    if (!UUID.test(id)) return { status: "error", message: "That project doesn't exist." };
    const { data, error } = await supabase
      .from("portfolio_items")
      .update(values)
      .eq("id", id)
      .select("id");
    if (error || data.length === 0) {
      return { status: "error", message: "Couldn't save the project. Try again." };
    }
    refresh();
    return { status: "saved" };
  }

  const { data: existing } = await supabase
    .from("portfolio_items")
    .select("key")
    .eq("workspace_id", workspaceId);
  const { data, error } = await supabase
    .from("portfolio_items")
    .insert({
      ...values,
      workspace_id: workspaceId,
      key: newKey(
        [title],
        (existing ?? []).flatMap((r) => (r.key ? [r.key] : [])),
      ),
      position: existing?.length ?? 0,
    })
    .select("id")
    .single();
  if (error) return { status: "error", message: "Couldn't add the project. Try again." };
  refresh();
  redirect(`/app/library/projects/${data.id}?added=1`);
}

export async function deleteProject(id: string): Promise<void> {
  if (!UUID.test(id)) return;
  const { supabase } = await requireUser();
  const { data } = await supabase
    .from("portfolio_items")
    .select("image_paths")
    .eq("id", id)
    .maybeSingle();
  // Its images go with it; its reviews stay, no longer tied to a project.
  if (data?.image_paths.length) await supabase.storage.from("portfolio").remove(data.image_paths);
  await supabase.from("portfolio_items").delete().eq("id", id);
  refresh();
  redirect("/app/library");
}

// Facts ----------------------------------------------------------------------------------------

export type FactResult = { ok: true } | { ok: false; error: string };

export async function saveFact(form: FormData): Promise<FactResult> {
  const id = field(form, "id");
  const section = field(form, "section");
  const value = clip(field(form, "value"), LIMITS.factValue);
  if (!isSection(section)) return { ok: false, error: "Pick a section." };
  if (!value) return { ok: false, error: "Write the fact." };
  const values = {
    section,
    value,
    grouping: clip(field(form, "grouping"), LIMITS.factLabel),
    label: clip(field(form, "label"), LIMITS.factLabel),
    is_private: field(form, "private") === "on",
    status: field(form, "status") === "draft" ? ("draft" as const) : ("ready" as const),
  };

  const { supabase, workspaceId } = await workspace();
  if (id) {
    if (!UUID.test(id)) return { ok: false, error: "That fact doesn't exist." };
    // The key stays as it was: drafts may already cite it.
    const { error } = await supabase.from("profile_facts").update(values).eq("id", id);
    if (error) return { ok: false, error: "Couldn't save. Try again." };
  } else {
    const { data: existing } = await supabase
      .from("profile_facts")
      .select("key, position")
      .eq("workspace_id", workspaceId);
    const rows = existing ?? [];
    const key = newKey(
      values.is_private
        ? ["private", values.label || values.value]
        : [section, values.grouping, values.label || values.value],
      rows.map((r) => r.key),
    );
    const { error } = await supabase.from("profile_facts").insert({
      ...values,
      workspace_id: workspaceId,
      key,
      position: Math.max(-1, ...rows.map((r) => r.position)) + 1,
    });
    if (error) return { ok: false, error: "Couldn't add the fact. Try again." };
  }
  refresh();
  return { ok: true };
}

export async function setFactStatus(id: string, status: "draft" | "ready"): Promise<FactResult> {
  if (!UUID.test(id)) return { ok: false, error: "That fact doesn't exist." };
  const { supabase } = await requireUser();
  const { error } = await supabase.from("profile_facts").update({ status }).eq("id", id);
  if (error) return { ok: false, error: "Couldn't change it. Try again." };
  refresh();
  return { ok: true };
}

export async function deleteFact(id: string): Promise<FactResult> {
  if (!UUID.test(id)) return { ok: false, error: "That fact doesn't exist." };
  const { supabase } = await requireUser();
  const { error } = await supabase.from("profile_facts").delete().eq("id", id);
  if (error) return { ok: false, error: "Couldn't delete it. Try again." };
  refresh();
  return { ok: true };
}
