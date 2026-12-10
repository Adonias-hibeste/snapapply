export type ImageType = "image/png" | "image/jpeg" | "image/webp";

/**
 * What an image really is, from its first bytes; null for anything else. The file name and the
 * type the browser claims are not trusted.
 */
export function sniffImage(bytes: Uint8Array): ImageType | null {
  const at = (i: number, ...values: number[]) => values.every((v, k) => bytes[i + k] === v);
  if (at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
  if (at(0, 0xff, 0xd8, 0xff)) return "image/jpeg";
  // "RIFF" .... "WEBP"
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return "image/webp";
  return null;
}

export const IMAGE_EXTENSIONS: Record<ImageType, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};

/** Thrown for a file that claims to be an image but does not parse as one. */
export class BadImage extends Error {}

const u16be = (b: Uint8Array, i: number) => ((b[i] ?? 0) << 8) | (b[i + 1] ?? 0);
const u32be = (b: Uint8Array, i: number) => u16be(b, i) * 0x10000 + u16be(b, i + 2);
const u16le = (b: Uint8Array, i: number) => (b[i] ?? 0) | ((b[i + 1] ?? 0) << 8);
const u24le = (b: Uint8Array, i: number) => u16le(b, i) | ((b[i + 2] ?? 0) << 16);
const u32le = (b: Uint8Array, i: number) => u16le(b, i) + u16le(b, i + 2) * 0x10000;
const ascii = (b: Uint8Array, i: number, n: number) => String.fromCharCode(...b.subarray(i, i + n));

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

// JPEG segments that can carry location, camera, author or comments: APP1 (EXIF, XMP),
// APP3 to APP13 (IPTC and vendor data), APP15 and COM. JFIF (APP0), ICC colour (APP2) and
// Adobe (APP14) stay, since they change how the picture looks.
const JPEG_DROP = new Set([0xe1, ...Array.from({ length: 11 }, (_, i) => 0xe3 + i), 0xef, 0xfe]);

function stripJpeg(b: Uint8Array): Uint8Array {
  const parts: Uint8Array[] = [b.subarray(0, 2)];
  let i = 2;
  while (i < b.length) {
    if (b[i] !== 0xff) throw new BadImage("broken JPEG");
    while (b[i + 1] === 0xff) i++; // fill bytes
    const marker = b[i + 1] ?? 0;
    // Start of scan: the compressed picture runs to the end of the file.
    if (marker === 0xda) {
      parts.push(b.subarray(i));
      return concat(parts);
    }
    if (marker === 0xd9) {
      parts.push(b.subarray(i, i + 2));
      return concat(parts);
    }
    if ((marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
      parts.push(b.subarray(i, i + 2));
      i += 2;
      continue;
    }
    const length = u16be(b, i + 2);
    if (length < 2 || i + 2 + length > b.length) throw new BadImage("broken JPEG");
    if (!JPEG_DROP.has(marker)) parts.push(b.subarray(i, i + 2 + length));
    i += 2 + length;
  }
  throw new BadImage("JPEG without picture data");
}

// PNG text, time and EXIF chunks.
const PNG_DROP = new Set(["tEXt", "zTXt", "iTXt", "eXIf", "tIME"]);

function stripPng(b: Uint8Array): Uint8Array {
  const parts: Uint8Array[] = [b.subarray(0, 8)];
  let i = 8;
  while (i + 12 <= b.length) {
    const length = u32be(b, i);
    const type = ascii(b, i + 4, 4);
    const end = i + 12 + length;
    if (end > b.length) throw new BadImage("broken PNG");
    if (!PNG_DROP.has(type)) parts.push(b.subarray(i, end));
    i = end;
    if (type === "IEND") return concat(parts);
  }
  throw new BadImage("PNG without an end");
}

function stripWebp(b: Uint8Array): Uint8Array {
  const parts: Uint8Array[] = [];
  let i = 12;
  while (i + 8 <= b.length) {
    const type = ascii(b, i, 4);
    const size = u32le(b, i + 4);
    const end = i + 8 + size + (size % 2);
    if (i + 8 + size > b.length) throw new BadImage("broken WebP");
    if (type === "VP8X") {
      const chunk = b.slice(i, Math.min(end, b.length));
      // Flags byte: clear "has EXIF" (0x08) and "has XMP" (0x04).
      chunk[8] = (chunk[8] ?? 0) & ~0x0c;
      parts.push(chunk);
    } else if (type !== "EXIF" && type !== "XMP ") {
      parts.push(b.subarray(i, Math.min(end, b.length)));
    }
    i = end;
  }
  const body = concat(parts);
  const header = new Uint8Array(12);
  header.set(b.subarray(0, 12));
  const size = body.length + 4;
  header.set([size & 0xff, (size >> 8) & 0xff, (size >> 16) & 0xff, (size >>> 24) & 0xff], 4);
  return concat([header, body]);
}

/**
 * The same image without metadata: location, camera and device details, author, comments and
 * times. Pixels are not touched. A JPEG's rotation flag goes too, which matters little for
 * screenshots.
 */
export function stripMetadata(bytes: Uint8Array, type: ImageType): Uint8Array {
  if (type === "image/jpeg") return stripJpeg(bytes);
  if (type === "image/png") return stripPng(bytes);
  return stripWebp(bytes);
}

/** Width and height from the header, without decoding the picture. */
export function imageSize(b: Uint8Array, type: ImageType): { width: number; height: number } {
  if (type === "image/png") {
    if (ascii(b, 12, 4) !== "IHDR") throw new BadImage("broken PNG");
    return { width: u32be(b, 16), height: u32be(b, 20) };
  }
  if (type === "image/jpeg") {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) throw new BadImage("broken JPEG");
      const marker = b[i + 1] ?? 0;
      // Start of frame markers (C0 to CF except C4, C8 and CC) hold the size.
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
        return { height: u16be(b, i + 5), width: u16be(b, i + 7) };
      }
      if (marker === 0xda || marker === 0xd9) break;
      i += 2 + u16be(b, i + 2);
    }
    throw new BadImage("JPEG without a size");
  }
  let i = 12;
  while (i + 8 <= b.length) {
    const type4 = ascii(b, i, 4);
    const d = i + 8;
    if (type4 === "VP8X") return { width: u24le(b, d + 4) + 1, height: u24le(b, d + 7) + 1 };
    if (type4 === "VP8 ")
      return { width: u16le(b, d + 6) & 0x3fff, height: u16le(b, d + 8) & 0x3fff };
    if (type4 === "VP8L") {
      const bits = u32le(b, d + 1);
      return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
    }
    const size = u32le(b, i + 4);
    i += 8 + size + (size % 2);
  }
  throw new BadImage("WebP without a size");
}
