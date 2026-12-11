/**
 * After both parties sign (M5 step 11, D74): make the signed PDF, store it with its SHA-256
 * (worked out by Postgres), then email each party their copy. Without a renderer the copies go
 * as HTML; a PDF that fails is marked failed and can be tried again from the app.
 */
import type { Logger } from "pino";
import { dealSchema } from "@applyvue/core/deal/deal";
import { certificateHtml, withAddons } from "@applyvue/core/deal/sign";
import { parseSigned, signedCopyMails } from "@applyvue/core/deal/signed";
import type { Mailer } from "@applyvue/core/mail";
import type { Db } from "../followups.js";
import type { PdfRenderer } from "./pdf.js";

export interface SignedCopyOptions {
  renderer?: PdfRenderer | undefined;
  mailer?: Mailer | undefined;
  logger: Logger;
}

const load = async (db: Db, sendId: string) => {
  const [row] = await db.query<{ r: unknown }>("select app.signed_record($1) as r", [sendId]);
  return parseSigned(row?.r ?? null);
};

/** Makes the PDF if it is waiting. Returns whether one is ready. */
async function makePdf(db: Db, sendId: string, options: SignedCopyOptions): Promise<void> {
  const { renderer, logger } = options;
  if (!renderer) return;
  // Claim it, so two workers never print the same version.
  const claimed = await db.query<{ id: string }>(
    `update public.deal_sends set pdf_status = 'rendering', pdf_updated_at = now()
     where id = $1 and pdf_status = 'pending' and completed_at is not null returning id`,
    [sendId],
  );
  if (!claimed.length) return;
  const signed = await load(db, sendId);
  if (!signed?.record.completedAt) return;
  try {
    const started = Date.now();
    const pdf = await renderer.render([signed.html, certificateHtml(signed.record)], {
      title: `Signed: ${signed.record.title} (version ${String(signed.record.version)})`,
      date: new Date(signed.record.completedAt),
    });
    await db.transaction(async (tx) => {
      await tx.query(
        `insert into public.deal_signed_pdfs (deal_send_id, workspace_id, pdf)
         select id, workspace_id, $2 from public.deal_sends where id = $1
         on conflict (deal_send_id) do nothing`,
        [sendId, Buffer.from(pdf)],
      );
      await tx.query(
        `update public.deal_sends set pdf_status = 'ready', pdf_updated_at = now() where id = $1`,
        [sendId],
      );
      await tx.query(
        `insert into public.audit_events (workspace_id, action, target_type, target_id, data)
         select ds.workspace_id, 'deal.pdf_made', 'deal_send', ds.id::text,
                jsonb_build_object('version', ds.n, 'sha256', encode(p.sha256, 'hex'))
         from public.deal_sends ds join public.deal_signed_pdfs p on p.deal_send_id = ds.id
         where ds.id = $1`,
        [sendId],
      );
    });
    logger.info({ send: sendId, bytes: pdf.length, ms: Date.now() - started }, "signed pdf made");
  } catch (err) {
    await db.query(
      `update public.deal_sends set pdf_status = 'failed', pdf_updated_at = now() where id = $1`,
      [sendId],
    );
    logger.error(
      { send: sendId, err: err instanceof Error ? err.name : "unknown" },
      "signed pdf failed",
    );
  }
}

/** Emails each party their copy, once. */
async function sendCopies(db: Db, sendId: string, options: SignedCopyOptions): Promise<void> {
  const { mailer, logger } = options;
  if (!mailer) return;
  const [row] = await db.query<{
    data: unknown;
    addons: string[] | null;
    instructions: string | null;
    copies_sent_at: Date | null;
    pdf: Buffer | null;
  }>(
    `select ds.data, coalesce(ds.accepted_addons, ds.client_addons) as addons,
            dp.data #>> '{payment,instructions}' as instructions, ds.copies_sent_at,
            p.pdf
     from public.deal_sends ds
     left join public.deal_packs dp on dp.application_id = ds.application_id
     left join public.deal_signed_pdfs p on p.deal_send_id = ds.id
     where ds.id = $1 and ds.completed_at is not null`,
    [sendId],
  );
  if (!row || row.copies_sent_at) return;
  const signed = await load(db, sendId);
  const parsed = dealSchema.safeParse(row.data);
  if (!signed || !parsed.success) return;
  const deal = {
    ...(row.addons ? withAddons(parsed.data, row.addons) : parsed.data),
    // How to pay comes from the live deal pack, not the version (D73).
    payment: { instructions: row.instructions ?? "" },
  };
  const freelancer = signed.record.signatures.find((s) => s.party === "freelancer");
  const mails = signedCopyMails(
    signed,
    deal,
    freelancer?.name ?? "",
    row.pdf ? new Uint8Array(row.pdf) : null,
  );
  // A failure throws, so the job retries; each email has its own key and never goes twice.
  for (const m of mails) await mailer.send(m);
  await db.query(`update public.deal_sends set copies_sent_at = now() where id = $1`, [sendId]);
  logger.info({ send: sendId, emails: mails.length, pdf: row.pdf !== null }, "signed copies sent");
}

export async function finishSigned(
  db: Db,
  sendId: string,
  options: SignedCopyOptions,
): Promise<void> {
  await makePdf(db, sendId, options);
  await sendCopies(db, sendId, options);
}
