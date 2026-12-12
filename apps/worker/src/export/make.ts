/**
 * Makes a data export (M6 step 4, D80): claims the request, reads the workspace's rows, files
 * and signed PDFs, uploads the zip to the private "exports" bucket and tells the user through
 * the bell. Expired archives are deleted by expireExports.
 */
import type { Logger } from "pino";
import type { Db } from "../followups.js";
import { buildArchive, type ArchiveFile } from "./archive.js";
import type { FileStore } from "./storage.js";

export interface ExportOptions {
  files: FileStore;
  logger: Logger;
}

/** Days an archive can be downloaded. */
export const EXPORT_DAYS = 7;
const BUCKETS = ["captures", "knowledge", "portfolio"];
// Tables that are ours to run the service, not the user's data.
const SKIP_TABLES = new Set(["data_exports", "telegram_link_tokens"]);
// Columns that hold secrets or raw bytes (signed PDFs come as files instead).
const skipColumn = (name: string, type: string) =>
  type === "bytea" || /(_hash|token|secret)$/.test(name);
const quote = (ident: string) => `"${ident.replaceAll('"', '""')}"`;

async function workspaceTables(db: Db, workspaceId: string): Promise<Record<string, unknown[]>> {
  const columns = await db.query<{ table_name: string; column_name: string; data_type: string }>(
    `select c.table_name, c.column_name, c.data_type
     from information_schema.columns c
     join information_schema.tables t
       on t.table_schema = c.table_schema and t.table_name = c.table_name
     where c.table_schema = 'public' and t.table_type = 'BASE TABLE'
       and c.table_name in (select table_name from information_schema.columns
                            where table_schema = 'public' and column_name = 'workspace_id')
     order by c.table_name, c.ordinal_position`,
  );
  const byTable = new Map<string, string[]>();
  for (const c of columns) {
    if (SKIP_TABLES.has(c.table_name) || skipColumn(c.column_name, c.data_type)) continue;
    byTable.set(c.table_name, [...(byTable.get(c.table_name) ?? []), c.column_name]);
  }
  const tables: Record<string, unknown[]> = {};
  for (const [table, cols] of byTable) {
    // Names come from the catalogue, quoted; the workspace id is a parameter.
    const [row] = await db.query<{ rows: unknown[] }>(
      `select coalesce(json_agg(t), '[]'::json) as rows
       from (select ${cols.map(quote).join(", ")} from public.${quote(table)}
             where workspace_id = $1) t`,
      [workspaceId],
    );
    tables[table] = row?.rows ?? [];
  }
  return tables;
}

export async function makeExport(db: Db, exportId: string, options: ExportOptions): Promise<void> {
  const { files, logger } = options;
  const [claimed] = await db.query<{ workspace_id: string; requested_by: string | null }>(
    `update public.data_exports set status = 'making'
     where id = $1 and status = 'pending' returning workspace_id, requested_by`,
    [exportId],
  );
  if (!claimed) return;
  const ws = claimed.workspace_id;
  try {
    const started = Date.now();
    const [account] = await db.query<Record<string, unknown>>(
      `select u.email, u.created_at as account_created_at, w.name as workspace_name,
              w.id as workspace_id
       from public.workspaces w left join auth.users u on u.id = $2 where w.id = $1`,
      [ws, claimed.requested_by],
    );
    const tables = await workspaceTables(db, ws);
    const stored = await db.query<{ bucket_id: string; name: string; size: string | null }>(
      `select bucket_id, name, metadata->>'size' as size from storage.objects
       where bucket_id = any($2) and name like $1 || '/%' order by name`,
      [ws, BUCKETS],
    );
    const pdfs = await db.query<{ deal_send_id: string; size: number }>(
      `select deal_send_id, length(pdf) as size from public.deal_signed_pdfs where workspace_id = $1`,
      [ws],
    );
    const list: ArchiveFile[] = [
      ...stored.map((o) => ({
        path: `${o.bucket_id}/${o.name.slice(ws.length + 1)}`,
        size: Number(o.size ?? 0),
        read: () => files.download(o.bucket_id, o.name, 50 * 1024 * 1024),
      })),
      ...pdfs.map((p) => ({
        path: `signed-deals/${p.deal_send_id}.pdf`,
        size: p.size,
        read: async () => {
          const [r] = await db.query<{ pdf: Buffer }>(
            "select pdf from public.deal_signed_pdfs where deal_send_id = $1",
            [p.deal_send_id],
          );
          if (!r) throw new Error("signed PDF gone");
          return new Uint8Array(r.pdf);
        },
      })),
    ];
    const { zip, skipped } = await buildArchive({
      exportedAt: new Date(),
      account: account ?? {},
      tables,
      files: list,
    });
    const path = `${ws}/${exportId}.zip`;
    await files.upload("exports", path, zip, "application/zip");
    await db.transaction(async (tx) => {
      await tx.query(
        `update public.data_exports set status = 'ready', storage_path = $2, size_bytes = $3,
           finished_at = now(), expires_at = now() + make_interval(days => $4)
         where id = $1`,
        [exportId, path, zip.byteLength, EXPORT_DAYS],
      );
      await tx.query(
        `select app.notify($1, 'export_ready', null, null, 'Your data export is ready to download')`,
        [ws],
      );
      await tx.query(
        `insert into public.audit_events (workspace_id, action, target_type, target_id, data)
         values ($1, 'data.export_ready', 'data_export', $2, jsonb_build_object('bytes', $3::bigint))`,
        [ws, exportId, zip.byteLength],
      );
    });
    logger.info(
      {
        exportId,
        tables: Object.keys(tables).length,
        files: list.length - skipped.length,
        skipped: skipped.length,
        bytes: zip.byteLength,
        ms: Date.now() - started,
      },
      "data export ready",
    );
  } catch (err) {
    logger.error({ err, exportId }, "data export failed");
    await db.query(
      `update public.data_exports set status = 'failed', finished_at = now(),
         error = 'The export could not be made. Try again in a few minutes.'
       where id = $1`,
      [exportId],
    );
  }
}

/** Deletes archives past their date, and gives up on exports stuck for half an hour. */
export async function expireExports(db: Db, files: FileStore): Promise<number> {
  await db.query(
    `update public.data_exports set status = 'failed', finished_at = now(),
       error = 'The export took too long. Try again.'
     where status = 'making' and created_at < now() - interval '30 minutes'`,
  );
  const old = await db.query<{ id: string; storage_path: string }>(
    `select id, storage_path from public.data_exports
     where status = 'ready' and expires_at < now() limit 50`,
  );
  if (!old.length) return 0;
  await files.remove(
    "exports",
    old.map((e) => e.storage_path),
  );
  await db.query(
    `update public.data_exports set status = 'expired', storage_path = null where id = any($1)`,
    [old.map((e) => e.id)],
  );
  return old.length;
}
