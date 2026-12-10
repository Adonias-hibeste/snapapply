"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { IMAGE_EXTENSIONS } from "@applyvue/core/images";
import { newKey } from "@applyvue/core/library";
import { MIN_VOICE_SAMPLES } from "@applyvue/core/voice";
import { field } from "../form";
import { requireWorkspace } from "../library/workspace";
import { prepareImage } from "../uploads";
import { CURRENCIES, FONT_PAIRS } from "./options";

export type StepState = { status: "idle" } | { status: "error"; message: string };

const fail = (message: string): StepState => ({ status: "error", message });
const next = (step: string): never => redirect(`/app/welcome?step=${step}`);

const validTimezone = (tz: string) => {
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
};

/** Step 1: name, what you do, skills, rate. Name, headline and skills become Ready facts. */
export async function saveAbout(_prev: StepState, form: FormData): Promise<StepState> {
  const name = field(form, "name").trim().slice(0, 80);
  const headline = field(form, "headline").trim().slice(0, 160);
  const skills = [
    ...new Set(
      field(form, "skills")
        .split(/[,\n]/)
        .map((s) => s.trim().slice(0, 60))
        .filter(Boolean),
    ),
  ].slice(0, 50);
  const rateText = field(form, "rate").trim();
  const currency = field(form, "currency");
  const timezone = field(form, "timezone");
  if (!name) return fail("Add your name.");
  if (!headline) return fail("Say what you do in a few words.");
  if (skills.length === 0) return fail("Add at least one skill.");
  const rate = rateText ? Number(rateText) : null;
  if (rate !== null && (!Number.isFinite(rate) || rate < 0 || rate > 100_000)) {
    return fail("Use a number for your rate.");
  }
  if (!CURRENCIES.includes(currency)) return fail("Choose a currency.");

  const { supabase, user, workspaceId } = await requireWorkspace();
  const { error } = await supabase
    .from("profiles")
    .update({
      display_name: name,
      headline,
      skills,
      currency,
      // Money is stored in minor units (cents).
      hourly_rate_minor: rate === null ? null : Math.round(rate * 100),
      ...(validTimezone(timezone) ? { timezone } : {}),
    })
    .eq("user_id", user.id)
    .eq("workspace_id", workspaceId);
  if (error) return fail("Couldn't save that. Try again.");

  // What the user typed about themselves is true by definition, so it is Ready for drafts.
  // Skills already in the library are not added twice.
  const { data: existing } = await supabase.from("profile_facts").select("key, section, value");
  const taken = new Set((existing ?? []).map((f) => f.key));
  const known = new Set(
    (existing ?? []).filter((f) => f.section === "skills").map((f) => f.value.toLowerCase()),
  );
  const skillFacts = skills
    .filter((s) => !known.has(s.toLowerCase()))
    .map((s) => {
      const key = newKey(["skills", s], taken);
      taken.add(key);
      return { key, section: "skills", grouping: "Skills", label: "", value: s };
    });
  const facts = [
    { key: "identity.name", section: "identity", grouping: "", label: "Name", value: name },
    { key: "identity.title", section: "identity", grouping: "", label: "Title", value: headline },
    ...skillFacts,
  ];
  const { error: factError } = await supabase.from("profile_facts").upsert(
    facts.map((f, i) => ({
      workspace_id: workspaceId,
      ...f,
      status: "ready" as const,
      position: i,
    })),
    { onConflict: "workspace_id,key" },
  );
  if (factError) return fail("Couldn't save your skills. Try again.");
  revalidatePath("/app/library");
  next("work");
  return { status: "idle" };
}

/** Step 2: up to three projects. Images can be added on each project's page later. */
export async function saveProjects(_prev: StepState, form: FormData): Promise<StepState> {
  const entries = [0, 1, 2]
    .map((i) => ({
      title: field(form, `title${String(i)}`)
        .trim()
        .slice(0, 120),
      built: field(form, `built${String(i)}`)
        .trim()
        .slice(0, 2000),
      stack: field(form, `stack${String(i)}`)
        .split(",")
        .map((s) => s.trim().slice(0, 60))
        .filter(Boolean)
        .slice(0, 20),
    }))
    .filter((e) => e.title || e.built);
  if (entries.some((e) => !e.title)) return fail("Give each project a name.");
  if (entries.some((e) => !e.built)) return fail("Say what you built for each project.");

  const { supabase, workspaceId } = await requireWorkspace();
  const { data: existing } = await supabase.from("portfolio_items").select("key");
  const taken = new Set((existing ?? []).flatMap((p) => (p.key ? [p.key] : [])));
  for (const entry of entries) {
    const key = newKey([entry.title], taken);
    taken.add(key);
    const { error } = await supabase.from("portfolio_items").insert({
      workspace_id: workspaceId,
      key,
      title: entry.title,
      built: entry.built,
      stack: entry.stack,
      // The stack doubles as tags, so matching finds these projects from day one.
      tags: entry.stack.map((s) => s.toLowerCase()),
      status: "ready",
    });
    if (error) return fail("Couldn't save a project. Try again.");
  }
  revalidatePath("/app/library");
  next("voice");
  return { status: "idle" };
}

/** Step 3: messages the user wrote. Three or more start the voice build. */
export async function saveSamples(_prev: StepState, form: FormData): Promise<StepState> {
  const bodies = [0, 1, 2]
    .map((i) =>
      field(form, `sample${String(i)}`)
        .replace(/\r\n?/g, "\n")
        .trim(),
    )
    .filter(Boolean);
  if (bodies.some((b) => b.length < 20)) return fail("Each message needs at least a few lines.");
  if (bodies.some((b) => b.length > 20_000)) return fail("A message is too long.");
  const { supabase, workspaceId } = await requireWorkspace();
  if (bodies.length) {
    const { error } = await supabase
      .from("voice_samples")
      .insert(bodies.map((body) => ({ workspace_id: workspaceId, channel: "general", body })));
    if (error) return fail("Couldn't save your messages. Try again.");
  }
  const { count } = await supabase
    .from("voice_samples")
    .select("id", { count: "exact", head: true });
  if ((count ?? 0) >= MIN_VOICE_SAMPLES) {
    await supabase
      .from("voice_profiles")
      .upsert({ workspace_id: workspaceId, status: "pending", error: null });
  }
  next("brand");
  return { status: "idle" };
}

/** Step 4: accent colour, font and an optional logo, for proof pages later. */
export async function saveBrand(_prev: StepState, form: FormData): Promise<StepState> {
  const accent = field(form, "accent");
  const font = field(form, "font");
  if (!/^#[0-9A-Fa-f]{6}$/.test(accent)) return fail("Choose a colour.");
  if (!(FONT_PAIRS as readonly string[]).includes(font)) return fail("Choose a font.");
  const { supabase, workspaceId } = await requireWorkspace();
  let logoPath: string | undefined;
  const logo = form.get("logo");
  if (logo instanceof File && logo.size > 0) {
    const image = await prepareImage(logo);
    if (!image.ok) return fail(image.error);
    logoPath = `${workspaceId}/brand/logo-${randomUUID()}.${IMAGE_EXTENSIONS[image.type]}`;
    const upload = await supabase.storage
      .from("portfolio")
      .upload(logoPath, image.bytes, { contentType: image.type, upsert: false });
    if (upload.error) return fail("Couldn't upload the logo. Try again.");
  }
  const { error } = await supabase.from("brand_kits").upsert({
    workspace_id: workspaceId,
    accent: accent.toUpperCase(),
    font_pair: font,
    ...(logoPath ? { logo_path: logoPath } : {}),
  });
  if (error) return fail("Couldn't save your brand. Try again.");
  await finish();
  next("job");
  return { status: "idle" };
}

async function finish() {
  const { supabase, user, workspaceId } = await requireWorkspace();
  await supabase
    .from("profiles")
    .update({ onboarded_at: new Date().toISOString() })
    .eq("user_id", user.id)
    .eq("workspace_id", workspaceId)
    .is("onboarded_at", null);
}

/** Skips the rest of the setup; everything stays reachable from the app. */
export async function skipOnboarding(): Promise<void> {
  await finish();
  redirect("/app");
}
