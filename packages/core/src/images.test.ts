import { describe, expect, it } from "vitest";
import { BadImage, imageSize, sniffImage, stripMetadata } from "./images.js";

const bytes = (...b: number[]) => new Uint8Array([...b, ...Array<number>(16).fill(0)]);

describe("sniffImage", () => {
  it("knows PNG, JPEG and WebP by their bytes", () => {
    expect(sniffImage(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))).toBe("image/png");
    expect(sniffImage(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe("image/jpeg");
    expect(sniffImage(bytes(0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50))).toBe(
      "image/webp",
    );
  });

  it("refuses anything else, whatever it is called", () => {
    expect(sniffImage(new TextEncoder().encode("<svg onload=alert(1)>"))).toBeNull();
    expect(sniffImage(new TextEncoder().encode("%PDF-1.7"))).toBeNull();
    expect(sniffImage(new Uint8Array())).toBeNull();
  });
});

const enc = (s: string) => Array.from(new TextEncoder().encode(s));
const be16 = (n: number) => [n >> 8, n & 0xff];
const be32 = (n: number) => [n >>> 24, (n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
const le32 = (n: number) => [n & 0xff, (n >> 8) & 0xff, (n >> 16) & 0xff, n >>> 24];
const has = (bytes: Uint8Array, text: string) =>
  new TextDecoder("latin1").decode(bytes).includes(text);

function jpeg() {
  const seg = (marker: number, body: number[]) => [0xff, marker, ...be16(body.length + 2), ...body];
  return new Uint8Array([
    0xff,
    0xd8,
    ...seg(0xe0, enc("JFIF\0")),
    ...seg(0xe1, enc("Exif\0\0GPS 9.03N 38.74E")),
    ...seg(0xfe, enc("Shot by Ada")),
    ...seg(0xc0, [8, ...be16(1080), ...be16(1920), 3]),
    ...seg(0xda, [1, 2, 3]),
    0x11,
    0x22,
    0xff,
    0xd9,
  ]);
}

function png() {
  const chunk = (type: string, data: number[]) => [
    ...be32(data.length),
    ...enc(type),
    ...data,
    0,
    0,
    0,
    0,
  ];
  return new Uint8Array([
    0x89,
    0x50,
    0x4e,
    0x47,
    0x0d,
    0x0a,
    0x1a,
    0x0a,
    ...chunk("IHDR", [...be32(1170), ...be32(2532), 8, 6, 0, 0, 0]),
    ...chunk("tEXt", enc("Author\0Ada")),
    ...chunk("eXIf", enc("GPS")),
    ...chunk("IDAT", [1, 2, 3]),
    ...chunk("IEND", []),
  ]);
}

function webp() {
  const chunk = (type: string, data: number[]) => [
    ...enc(type),
    ...le32(data.length),
    ...data,
    ...(data.length % 2 ? [0] : []),
  ];
  const body = [
    ...enc("WEBP"),
    // Flags 0x0c: has EXIF and XMP. Canvas 800 x 600 (stored minus one).
    ...chunk("VP8X", [0x0c, 0, 0, 0, 0x1f, 0x03, 0x00, 0x57, 0x02, 0x00]),
    ...chunk("VP8L", [0x2f, 1, 2, 3, 4]),
    ...chunk("EXIF", enc("GPS 9.03N")),
    ...chunk("XMP ", enc("<x:creator>Ada</x:creator>")),
  ];
  return new Uint8Array([...enc("RIFF"), ...le32(body.length), ...body]);
}

describe("stripMetadata", () => {
  it("removes EXIF and comments from a JPEG and keeps the picture", () => {
    const out = stripMetadata(jpeg(), "image/jpeg");
    expect(has(out, "GPS")).toBe(false);
    expect(has(out, "Shot by")).toBe(false);
    expect(has(out, "JFIF")).toBe(true);
    expect(Array.from(out.slice(-4))).toEqual([0x11, 0x22, 0xff, 0xd9]);
    expect(imageSize(out, "image/jpeg")).toEqual({ width: 1920, height: 1080 });
  });

  it("removes text and EXIF chunks from a PNG", () => {
    const out = stripMetadata(png(), "image/png");
    expect(has(out, "Author")).toBe(false);
    expect(has(out, "eXIf")).toBe(false);
    expect(has(out, "IDAT")).toBe(true);
    expect(imageSize(out, "image/png")).toEqual({ width: 1170, height: 2532 });
  });

  it("removes EXIF and XMP from a WebP and fixes its header", () => {
    const out = stripMetadata(webp(), "image/webp");
    expect(has(out, "GPS")).toBe(false);
    expect(has(out, "creator")).toBe(false);
    expect(out[20]).toBe(0); // VP8X flags cleared
    expect((out[4] ?? 0) + (out[5] ?? 0) * 256).toBe(out.length - 8);
    expect(imageSize(out, "image/webp")).toEqual({ width: 800, height: 600 });
  });

  it("refuses files that only look like images", () => {
    const cut = jpeg().slice(0, 12);
    expect(() => stripMetadata(cut, "image/jpeg")).toThrow(BadImage);
    expect(() => stripMetadata(png().slice(0, 30), "image/png")).toThrow(BadImage);
  });
});
