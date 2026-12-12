/**
 * Supabase Storage over its REST API with the secret key, for the data export (M6 step 4):
 * read the workspace's files, write the archive, delete it when it expires.
 */
export interface FileStore {
  download(bucket: string, path: string, maxBytes: number): Promise<Uint8Array>;
  upload(bucket: string, path: string, data: Uint8Array, contentType: string): Promise<void>;
  remove(bucket: string, paths: string[]): Promise<void>;
}

const objectUrl = (base: string, bucket: string, path: string) =>
  new URL(
    `/storage/v1/object/${bucket}/${path.split("/").map(encodeURIComponent).join("/")}`,
    base,
  );

export function storageClient(supabaseUrl: string, secretKey: string): FileStore {
  const headers = { apikey: secretKey, authorization: `Bearer ${secretKey}` };
  return {
    async download(bucket, path, maxBytes) {
      const res = await fetch(objectUrl(supabaseUrl, bucket, path), {
        headers,
        signal: AbortSignal.timeout(30_000),
      });
      if (!res.ok) throw new Error(`storage download failed: ${String(res.status)}`);
      const data = new Uint8Array(await res.arrayBuffer());
      if (data.byteLength > maxBytes) throw new Error("file too large");
      return data;
    },
    async upload(bucket, path, data, contentType) {
      const res = await fetch(objectUrl(supabaseUrl, bucket, path), {
        method: "POST",
        headers: { ...headers, "content-type": contentType, "x-upsert": "true" },
        body: Buffer.from(data),
        signal: AbortSignal.timeout(60_000),
      });
      if (!res.ok) throw new Error(`storage upload failed: ${String(res.status)}`);
    },
    async remove(bucket, paths) {
      if (!paths.length) return;
      const res = await fetch(new URL(`/storage/v1/object/${bucket}`, supabaseUrl), {
        method: "DELETE",
        headers: { ...headers, "content-type": "application/json" },
        body: JSON.stringify({ prefixes: paths }),
        signal: AbortSignal.timeout(30_000),
      });
      if (!res.ok) throw new Error(`storage delete failed: ${String(res.status)}`);
    },
  };
}
