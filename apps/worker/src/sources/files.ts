/** Plain text of a PDF, pages joined by blank lines. */
export async function pdfText(data: Uint8Array): Promise<string> {
  // Loaded on first use: pdf.js is large and the free server has 512 MB.
  const { extractText, getDocumentProxy } = await import("unpdf");
  // pdf.js takes ownership of the buffer, so it gets a copy.
  const pdf = await getDocumentProxy(new Uint8Array(data));
  const { text } = await extractText(pdf, { mergePages: false });
  await pdf.cleanup();
  return text.join("\n\n");
}

/** Downloads a file from a private bucket with the secret key, refusing files over the limit. */
export function storageDownloader(
  supabaseUrl: string,
  secretKey: string,
  bucket: "knowledge" | "captures" = "knowledge",
  maxBytes = 5 * 1024 * 1024,
) {
  return async (path: string): Promise<Uint8Array> => {
    const url = new URL(
      `/storage/v1/object/${bucket}/${path.split("/").map(encodeURIComponent).join("/")}`,
      supabaseUrl,
    );
    const res = await fetch(url, {
      headers: { apikey: secretKey, authorization: `Bearer ${secretKey}` },
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) throw new Error(`storage download failed: ${String(res.status)}`);
    const size = Number(res.headers.get("content-length") ?? 0);
    if (size > maxBytes) throw new Error("file too large");
    const data = new Uint8Array(await res.arrayBuffer());
    if (data.byteLength > maxBytes) throw new Error("file too large");
    return data;
  };
}
