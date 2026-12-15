"use server";

import { SLOW_DOWN, withinUserLimit } from "@/lib/security/rate";

import { blockedBy } from "@/lib/plans";
import { parseBudget } from "@applyvue/core/budget";
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  isChannel,
  reviewedColumns,
  storedExtraction,
  type CaptureEdits,
} from "@applyvue/core/capture";
import { IMAGE_EXTENSIONS } from "@applyvue/core/images";
import type { Json } from "@applyvue/db/v1/database.types";
import { requireUser } from "../auth/session";
import { field } from "../form";
import { requireWorkspace } from "../library/workspace";
import { prepareImage } from "../uploads";
import { DEMO_REFUSAL } from "@/lib/demo/guard";
import { demoSession } from "@/lib/demo/session";

export type CaptureState =
  { status: "idle" } | { status: "error"; message: string; upgrade?: boolean };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_TEXT = 30_000;
const MAX_IMAGES = 8;

const fail = (message: string): CaptureState => ({ status: "error", message });

/** A link the user typed, or null if it is not an http(s) address. */
function readUrl(raw: string): string | null {
  try {
    const url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}

/** Starts a capture from the New job form, then opens its page to watch it being read. */
export async function captureJob(_prev: CaptureState, form: FormData): Promise<CaptureState> {
  const text = field(form, "text").replace(/\r\n?/g, "\n").trim();
  const rawUrl = field(form, "url").trim();
  const files = form.getAll("images").filter((f): f is File => f instanceof File && f.size > 0);
  if (files.length > 0 && (await demoSession())) return fail(DEMO_REFUSAL);

  if (text.length > MAX_TEXT) return fail("That's too long. Paste up to 30,000 characters.");
  if (files.length > MAX_IMAGES) return fail("Add up to 8 screenshots.");
  const url = rawUrl ? readUrl(rawUrl) : null;
  if (rawUrl && !url) return fail("That doesn't look like a web address.");
  if (!text && !url && files.length === 0) {
    return fail("Paste the post, give its link or add a screenshot.");
  }
  if (text && text.length < 20 && files.length === 0 && !url) {
    return fail("That's very short. Paste the whole post.");
  }

  // Every file is checked and stripped of metadata before anything is stored.
  const images: { bytes: Uint8Array; type: keyof typeof IMAGE_EXTENSIONS }[] = [];
  for (const file of files) {
    const image = await prepareImage(file);
    if (!image.ok) return fail(image.error);
    images.push(image);
  }

  const { supabase, workspaceId } = await requireWorkspace();
  if (!(await withinUserLimit(supabase, "user_capture"))) return fail(SLOW_DOWN);
  // The stored names never come from the user's file names.
  const folder = `${workspaceId}/${randomUUID()}`;
  const paths: string[] = [];
  for (const [i, image] of images.entries()) {
    const path = `${folder}/${String(i + 1)}.${IMAGE_EXTENSIONS[image.type]}`;
    const upload = await supabase.storage
      .from("captures")
      .upload(path, image.bytes, { contentType: image.type, upsert: false });
    if (upload.error) {
      if (paths.length) await supabase.storage.from("captures").remove(paths);
      return fail("Couldn't upload the screenshots. Try again.");
    }
    paths.push(path);
  }

  const inputs = [
    ...(text ? [{ kind: "text", text }] : []),
    ...(url ? [{ kind: "url", url }] : []),
    ...paths.map((storage_path) => ({ kind: "image", storage_path })),
  ];
  const source = paths.length ? "web_upload" : url && !text ? "web_url" : "web_text";
  const { data: jobId, error } = await supabase.rpc("create_job_capture", {
    workspace_id: workspaceId,
    source,
    inputs,
  });
  if (error) {
    if (paths.length) await supabase.storage.from("captures").remove(paths);
    const limit = await blockedBy(supabase, workspaceId, error);
    if (limit) return { status: "error", message: limit.error, upgrade: true };
    return fail("Couldn't save that. Try again.");
  }
  revalidatePath("/app");
  redirect(`/app/jobs/${jobId}`);
}

/** Reads a capture again, after a failure. Returns why not when a plan limit stops it. */
export async function readCaptureAgain(
  jobId: string,
): Promise<{ error: string; upgrade: boolean } | null> {
  if (!UUID.test(jobId)) return null;
  const { supabase } = await requireUser();
  if (!(await withinUserLimit(supabase, "user_capture")))
    return { error: SLOW_DOWN, upgrade: false };
  const { error } = await supabase
    .from("jobs")
    .update({ capture_status: "pending", capture_error: null })
    .eq("id", jobId)
    .in("capture_status", ["failed", "done"]);
  if (error) {
    const { data: job } = await supabase
      .from("jobs")
      .select("workspace_id")
      .eq("id", jobId)
      .maybeSingle();
    const limit = job ? await blockedBy(supabase, job.workspace_id, error) : null;
    return limit
      ? { error: limit.error, upgrade: true }
      : { error: "Couldn't read it again. Try again.", upgrade: false };
  }
  revalidatePath(`/app/jobs/${jobId}`);
  return null;
}

/** Throws a capture away with its screenshots. Jobs already in the tracker are kept. */
export async function discardCapture(jobId: string): Promise<void> {
  if (!UUID.test(jobId)) return;
  const { supabase } = await requireUser();
  const { count } = await supabase
    .from("applications")
    .select("id", { count: "exact", head: true })
    .eq("job_id", jobId);
  if ((count ?? 0) > 0) return;
  const { data } = await supabase
    .from("job_inputs")
    .select("storage_path")
    .eq("job_id", jobId)
    .not("storage_path", "is", null);
  const paths = (data ?? []).flatMap((r) => (r.storage_path ? [r.storage_path] : []));
  if (paths.length) await supabase.storage.from("captures").remove(paths);
  await supabase.from("jobs").delete().eq("id", jobId);
  revalidatePath("/app");
  redirect("/app");
}

const lines = (value: string, max: number, each: number) =>
  value
    .split("\n")
    .map((l) => l.trim().slice(0, each))
    .filter(Boolean)
    .slice(0, max);

/** Saves the checked fields and adds the job to the tracker. */
export async function saveCapture(
  jobId: string,
  _prev: CaptureState,
  form: FormData,
): Promise<CaptureState> {
  if (!UUID.test(jobId)) return fail("This job no longer exists.");
  const { supabase, workspaceId } = await requireWorkspace();
  const { data: job } = await supabase
    .from("jobs")
    .select("id, extraction, capture_status, applications(id)")
    .eq("id", jobId)
    .maybeSingle();
  if (!job) return fail("This job no longer exists.");
  const existing = job.applications[0]?.id;
  if (existing) redirect(`/app/applications/${existing}`);
  const extraction = storedExtraction(job.extraction);
  if (job.capture_status !== "done" || !extraction) return fail("This job hasn't been read yet.");

  const channel = field(form, "channel");
  const deadline = field(form, "deadline").trim();
  const link = field(form, "link").trim();
  const email = field(form, "email").trim();
  const budget = field(form, "budget").trim().slice(0, 200);
  if (budget && !parseBudget(budget)) {
    return fail("Write the budget with an amount, like $1,500 or $40/hr, or leave it empty.");
  }
  if (!isChannel(channel)) return fail("Choose where you'll apply.");
  if (deadline && !/^\d{4}-\d{2}-\d{2}$/.test(deadline))
    return fail("Use a date for the deadline.");
  if (link && !readUrl(link)) return fail("The link doesn't look like a web address.");
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return fail("The email doesn't look right.");
  }
  const edits: CaptureEdits = {
    kind: field(form, "kind") === "message" ? "message" : "application",
    role: field(form, "role").slice(0, 200),
    company: field(form, "company").slice(0, 200),
    contact: field(form, "contact").slice(0, 200),
    email: email.slice(0, 320),
    link: link ? (readUrl(link) ?? "") : "",
    deadline,
    budget,
    channel,
    requirements: lines(field(form, "requirements"), 30, 300),
    screeningQuestions: lines(field(form, "questions"), 20, 1000),
  };
  if (edits.kind === "application" && !edits.role.trim()) return fail("Add the role.");

  const columns = reviewedColumns(extraction, edits);
  // The extraction is plain JSON; its TypeScript type is just more specific than Json.
  const stored: NonNullable<Json> = JSON.parse(JSON.stringify(columns.extraction)) as never;
  const { error } = await supabase
    .from("jobs")
    .update({ ...columns, extraction: stored })
    .eq("id", jobId);
  if (error) return fail("Couldn't save the changes. Try again.");
  const { data: app, error: appError } = await supabase
    .from("applications")
    .insert({ workspace_id: workspaceId, job_id: jobId })
    .select("id")
    .single();
  if (appError) return fail("Couldn't add it to the tracker. Try again.");
  revalidatePath("/app");
  redirect(`/app/applications/${app.id}`);
}
