import "server-only";
import {
  BadImage,
  imageSize,
  sniffImage,
  stripMetadata,
  type ImageType,
} from "@applyvue/core/images";

// Every image the web app stores goes through here: checked by its bytes (not its name or the
// type the browser reports), limited in file size and pixel count, and stripped of metadata
// (location, camera, author) before it reaches the private bucket.

export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
// 40 megapixels: far above any screenshot, and keeps a small file from expanding into gigabytes
// of pixels when something decodes it later.
const MAX_PIXELS = 40_000_000;
/** How long a link to a private file works. */
export const SIGNED_URL_SECONDS = 300;

export type PreparedImage =
  { ok: true; bytes: Uint8Array; type: ImageType } | { ok: false; error: string };

export async function prepareImage(file: File): Promise<PreparedImage> {
  if (file.size > MAX_IMAGE_BYTES) return { ok: false, error: "Each image must be under 8 MB." };
  const raw = new Uint8Array(await file.arrayBuffer());
  const type = sniffImage(raw);
  if (!type) return { ok: false, error: "Images must be PNG, JPEG or WebP." };
  try {
    const { width, height } = imageSize(raw, type);
    if (width < 1 || height < 1 || width * height > MAX_PIXELS) {
      return { ok: false, error: "That image is too large. Use a screenshot under 40 megapixels." };
    }
    return { ok: true, bytes: stripMetadata(raw, type), type };
  } catch (error) {
    if (error instanceof BadImage) {
      return { ok: false, error: "One of the images is damaged. Try saving it again." };
    }
    throw error;
  }
}
