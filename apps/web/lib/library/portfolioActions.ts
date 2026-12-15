"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { IMAGE_EXTENSIONS } from "@applyvue/core/images";
import { field } from "../form";
import { prepareImage } from "../uploads";
import type { FormState } from "./actions";
import { requireWorkspace } from "./workspace";
import { DEMO_REFUSAL } from "@/lib/demo/guard";
import { demoSession } from "@/lib/demo/session";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_IMAGES = 6;
const fail = (message: string): FormState => ({ status: "error", message });
const refresh = (projectId: string) => {
  revalidatePath(`/app/library/projects/${projectId}`);
};

async function projectImages(projectId: string) {
  const { supabase, workspaceId } = await requireWorkspace();
  const { data } = await supabase
    .from("portfolio_items")
    .select("image_paths")
    .eq("id", projectId)
    .maybeSingle();
  return { supabase, workspaceId, paths: data?.image_paths ?? null };
}

// Images ---------------------------------------------------------------------------------------

export async function addImages(
  projectId: string,
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  if (await demoSession()) return fail(DEMO_REFUSAL);
  if (!UUID.test(projectId)) return fail("This project no longer exists.");
  const files = form.getAll("images").filter((f): f is File => f instanceof File && f.size > 0);
  if (files.length === 0) return fail("Choose an image.");
  const { supabase, workspaceId, paths } = await projectImages(projectId);
  if (!paths) return fail("This project no longer exists.");
  if (paths.length + files.length > MAX_IMAGES) return fail("A project can have up to 6 images.");

  const added: string[] = [];
  for (const file of files) {
    // Checked by its bytes, size limited, metadata stripped.
    const image = await prepareImage(file);
    if (!image.ok) {
      if (added.length) await supabase.storage.from("portfolio").remove(added);
      return fail(image.error);
    }
    const path = `${workspaceId}/${projectId}/${randomUUID()}.${IMAGE_EXTENSIONS[image.type]}`;
    const upload = await supabase.storage
      .from("portfolio")
      .upload(path, image.bytes, { contentType: image.type, upsert: false });
    if (upload.error) {
      if (added.length) await supabase.storage.from("portfolio").remove(added);
      return fail("Couldn't upload the image. Try again.");
    }
    added.push(path);
  }
  const { error } = await supabase
    .from("portfolio_items")
    .update({ image_paths: [...paths, ...added] })
    .eq("id", projectId);
  if (error) {
    await supabase.storage.from("portfolio").remove(added);
    return fail("Couldn't save the images. Try again.");
  }
  refresh(projectId);
  return { status: "saved" };
}

export async function removeImage(projectId: string, path: string): Promise<void> {
  if (!UUID.test(projectId)) return;
  const { supabase, paths } = await projectImages(projectId);
  if (!paths?.includes(path)) return;
  await supabase
    .from("portfolio_items")
    .update({ image_paths: paths.filter((p) => p !== path) })
    .eq("id", projectId);
  await supabase.storage.from("portfolio").remove([path]);
  refresh(projectId);
}

/** Moves an image one place earlier; the first image is the project's cover. */
export async function moveImageUp(projectId: string, path: string): Promise<void> {
  if (!UUID.test(projectId)) return;
  const { supabase, paths } = await projectImages(projectId);
  const at = paths?.indexOf(path) ?? -1;
  if (!paths || at < 1) return;
  const next = [...paths];
  [next[at - 1], next[at]] = [path, paths[at - 1] ?? path];
  await supabase.from("portfolio_items").update({ image_paths: next }).eq("id", projectId);
  refresh(projectId);
}

// Reviews --------------------------------------------------------------------------------------

export async function addReview(
  projectId: string,
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  if (!UUID.test(projectId)) return fail("This project no longer exists.");
  const author = field(form, "author").trim();
  const title = field(form, "authorTitle").trim();
  const body = field(form, "body").replace(/\r\n?/g, "\n").trim();
  const raw = field(form, "source").trim();
  if (!author) return fail("Add who wrote it.");
  if (body.length < 3) return fail("Paste what they wrote, word for word.");
  if (author.length > 120 || title.length > 120 || body.length > 5000) {
    return fail("That's too long.");
  }
  let source: URL;
  try {
    source = new URL(raw);
  } catch {
    return fail("Add the link where anyone can read this review.");
  }
  if (source.protocol !== "https:" && source.protocol !== "http:") {
    return fail("Use an http or https link.");
  }
  const { supabase, workspaceId } = await requireWorkspace();
  const { error } = await supabase.from("reviews").insert({
    workspace_id: workspaceId,
    portfolio_item_id: projectId,
    author_name: author,
    author_title: title || null,
    body,
    source_url: source.toString(),
  });
  if (error) return fail("Couldn't save the review. Try again.");
  refresh(projectId);
  return { status: "saved" };
}

export async function deleteReview(projectId: string, reviewId: string): Promise<void> {
  if (!UUID.test(projectId) || !UUID.test(reviewId)) return;
  const { supabase } = await requireWorkspace();
  await supabase.from("reviews").delete().eq("id", reviewId);
  refresh(projectId);
}
