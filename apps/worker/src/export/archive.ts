/**
 * The data export's zip (M6 step 4, D80): every table's rows for the workspace as JSON, the
 * uploaded files and signed PDFs, and a README saying what is where. Files that would push the
 * archive past the storage limit are left out and named in the README; the data never is.
 */
import { zipSync, strToU8, type Zippable } from "fflate";

/** Under the 50 MB per-file limit of free Supabase Storage, with room for the zip's own records. */
export const MAX_ARCHIVE_BYTES = 48 * 1024 * 1024;

export interface ArchiveFile {
  /** Path inside the archive, under files/. */
  path: string;
  size: number;
  read(): Promise<Uint8Array>;
}

export interface ArchiveInput {
  exportedAt: Date;
  account: Record<string, unknown>;
  tables: Record<string, unknown[]>;
  files: ArchiveFile[];
}

const readme = (input: ArchiveInput, included: string[], skipped: string[]) =>
  [
    "Applyvue data export",
    `Made ${input.exportedAt.toISOString()} for the workspace in account.json.`,
    "",
    "account.json      your sign-in email and workspace",
    "data/<table>.json every row of that table in your workspace, as JSON",
    "files/            files you uploaded (screenshots, CVs, images, logo) and signed deal PDFs",
    "",
    "Secrets (link and code hashes) are left out. Dates are in UTC.",
    `Tables: ${String(Object.keys(input.tables).length)}. Files: ${String(included.length)}.`,
    ...(skipped.length
      ? [
          "",
          "These files did not fit within the 48 MB limit for one archive and are not included.",
          "They are still in your account:",
          ...skipped.map((p) => `  ${p}`),
        ]
      : []),
    "",
  ].join("\n");

/** Builds the zip. Smaller files go first, so as many as possible fit. */
export async function buildArchive(
  input: ArchiveInput,
  max = MAX_ARCHIVE_BYTES,
): Promise<{ zip: Uint8Array; skipped: string[] }> {
  const entries: Zippable = {
    "account.json": [strToU8(JSON.stringify(input.account, null, 2)), { level: 6 }],
  };
  let used = 0;
  for (const [name, rows] of Object.entries(input.tables)) {
    const data = strToU8(JSON.stringify(rows, null, 2));
    used += data.byteLength;
    entries[`data/${name}.json`] = [data, { level: 6 }];
  }
  // JSON compresses well, so its raw size is a generous estimate of its share.
  const included: string[] = [];
  const skipped: string[] = [];
  for (const f of [...input.files].sort((a, b) => a.size - b.size)) {
    if (used + f.size > max) {
      skipped.push(f.path);
      continue;
    }
    // Images and PDFs are compressed already; storing them saves time on a small server.
    entries[`files/${f.path}`] = [await f.read(), { level: 0 }];
    used += f.size;
    included.push(f.path);
  }
  entries["README.txt"] = [strToU8(readme(input, included, skipped)), { level: 6 }];
  return { zip: zipSync(entries), skipped };
}
