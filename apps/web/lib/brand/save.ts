// Saves the brand kit (colour, font, logo) that proof pages and deal documents use. Shared by
// onboarding and Settings (M6 step 3).
import "server-only";
import { randomUUID } from "node:crypto";
import { IMAGE_EXTENSIONS } from "@applyvue/core/images";
import { field } from "../form";
import { requireWorkspace } from "../library/workspace";
import { FONT_PAIRS } from "../onboarding/options";
import { prepareImage } from "../uploads";
import { DEMO_REFUSAL } from "@/lib/demo/guard";
import { demoSession } from "@/lib/demo/session";

/** Null when saved, else what to tell the user. */
export async function saveBrandKit(form: FormData): Promise<string | null> {
  const accent = field(form, "accent");
  const font = field(form, "font");
  if (!/^#[0-9A-Fa-f]{6}$/.test(accent)) return "Choose a colour.";
  if (!(FONT_PAIRS as readonly string[]).includes(font)) return "Choose a font.";
  const { supabase, workspaceId } = await requireWorkspace();
  let logoPath: string | undefined;
  const logo = form.get("logo");
  if (logo instanceof File && logo.size > 0) {
    if (await demoSession()) return DEMO_REFUSAL;
    const image = await prepareImage(logo);
    if (!image.ok) return image.error;
    logoPath = `${workspaceId}/brand/logo-${randomUUID()}.${IMAGE_EXTENSIONS[image.type]}`;
    const upload = await supabase.storage
      .from("portfolio")
      .upload(logoPath, image.bytes, { contentType: image.type, upsert: false });
    if (upload.error) return "Couldn't upload the logo. Try again.";
  }
  const { error } = await supabase.from("brand_kits").upsert({
    workspace_id: workspaceId,
    accent: accent.toUpperCase(),
    font_pair: font,
    ...(logoPath ? { logo_path: logoPath } : {}),
  });
  return error ? "Couldn't save your brand. Try again." : null;
}
