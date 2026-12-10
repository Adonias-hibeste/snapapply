// Runs in the browser: makes large images smaller before upload, so eight screenshots fit in one
// request (Vercel accepts 4.5 MB) and the model reads fewer pixels. Text stays readable at 2400 px
// on the longest side. The server checks and strips every file again; nothing here is trusted.

const MAX_SIDE = 2400;
const KEEP_UNDER = 600 * 1024;
/** What all images together may weigh in one upload. */
export const UPLOAD_BUDGET = 4 * 1024 * 1024;

async function encode(canvas: HTMLCanvasElement, type: string, quality: number) {
  return new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, type, quality);
  });
}

export async function shrinkImage(file: File): Promise<File> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return file; // Not an image the browser can open; the server will say so.
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  if (scale === 1 && file.size <= KEEP_UNDER) {
    bitmap.close();
    return file;
  }
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  // WebP where the browser can write it (Safari may hand back PNG instead), JPEG otherwise.
  let blob = await encode(canvas, "image/webp", 0.9);
  if (!blob || blob.type !== "image/webp" || blob.size > KEEP_UNDER * 2) {
    blob = await encode(canvas, "image/jpeg", 0.85);
  }
  if (!blob) return file;
  // A smaller picture is kept even if its file is bigger: the model pays per pixel.
  if (scale === 1 && blob.size >= file.size) return file;
  const name = file.name.replace(/\.[^.]+$/, "") || "image";
  return new File([blob], `${name}.${blob.type === "image/webp" ? "webp" : "jpg"}`, {
    type: blob.type,
  });
}
