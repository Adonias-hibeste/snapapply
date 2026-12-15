"use server";

import { SLOW_DOWN, withinUserLimit } from "@/lib/security/rate";

import { storedExtraction } from "@applyvue/core/capture";
import { docSchema } from "@applyvue/core/documents";
import { prepareSend } from "@applyvue/core/send";
import { requireUser } from "../auth/session";
import { mailer } from "../mail/mailer";
import { DEMO_REFUSAL } from "@/lib/demo/guard";
import { demoSession } from "@/lib/demo/session";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/;

export interface EmailPreview {
  to: string;
  replyTo: string;
  fromName: string;
  subject: string;
  html: string;
}
export type PreviewResult = { ok: true; preview: EmailPreview } | { ok: false; error: string };
export type SendResult = { ok: true; to: string } | { ok: false; error: string };

/**
 * Everything about a send, read from the saved document (never from the browser), so what the
 * user previews is what goes out.
 */
async function loadSend(documentId: string, version: number) {
  const { supabase, user } = await requireUser();
  const { data } = await supabase
    .from("documents")
    .select(
      "id, version, subject, content, workspace_id, application:applications!inner(job:jobs!inner(extraction))",
    )
    .eq("id", documentId)
    .eq("kind", "proposal")
    .maybeSingle();
  if (!data) return { error: "That proposal no longer exists. Reload the page." } as const;
  if (data.version !== version) {
    return { error: "The proposal changed. Check it again, then send." } as const;
  }
  const doc = docSchema.safeParse(data.content);
  if (!doc.success) return { error: "This proposal can't be read. Open it again." } as const;

  const app = data.application as unknown as { job: { extraction: unknown } };
  // Copied exactly from the post; never guessed or edited (hard rule).
  const to = storedExtraction(app.job.extraction)?.contact_email.value?.trim() ?? "";
  if (!EMAIL.test(to)) {
    return { error: "The post has no email address to send to. Copy the email instead." } as const;
  }
  const replyTo = user.email ?? "";
  if (!EMAIL.test(replyTo)) {
    return { error: "Your account has no email address for replies." } as const;
  }
  const send = prepareSend(doc.data, data.subject, "email", { connectionNoteLimit: 300 });
  if (send.blockers.length) return { error: send.blockers.join(" ") } as const;

  const { data: profile } = await supabase
    .from("profiles")
    .select("display_name")
    .eq("user_id", user.id)
    .maybeSingle();
  return {
    supabase,
    mail: {
      to,
      replyTo,
      fromName: profile?.display_name ?? "",
      subject: (data.subject ?? "").trim(),
      text: send.text,
      html: send.html,
    },
  } as const;
}

/** What would be sent, for the confirm step. */
export async function previewProposalEmail(
  documentId: string,
  version: number,
): Promise<PreviewResult> {
  if (!UUID.test(documentId) || !Number.isInteger(version)) {
    return { ok: false, error: "That proposal no longer exists." };
  }
  const loaded = await loadSend(documentId, version);
  if ("error" in loaded) return { ok: false, error: loaded.error ?? "That didn't work." };
  const { to, replyTo, fromName, subject, html } = loaded.mail;
  return { ok: true, preview: { to, replyTo, fromName, subject, html } };
}

const REFUSED: Record<string, string> = {
  "40001": "The proposal changed. Check it again, then send.",
  "23505": "This version was already sent. Edit it to send again.",
  "54000": "You've reached today's limit of 30 emails. Try again tomorrow.",
  P0002: "That proposal no longer exists. Reload the page.",
};

/** Sends the saved version by email, only from the user's click on Send (ADR 0009). */
export async function sendProposalEmail(documentId: string, version: number): Promise<SendResult> {
  if (await demoSession()) return { ok: false, error: DEMO_REFUSAL };
  if (!UUID.test(documentId) || !Number.isInteger(version)) {
    return { ok: false, error: "That proposal no longer exists." };
  }
  const loaded = await loadSend(documentId, version);
  if ("error" in loaded) return { ok: false, error: loaded.error ?? "That didn't work." };
  const { supabase, mail } = loaded;
  if (!(await withinUserLimit(supabase, "user_email"))) return { ok: false, error: SLOW_DOWN };
  const out = mailer();

  const { data: sendId, error } = await supabase.rpc("start_email_send", {
    p_document_id: documentId,
    p_version: version,
    p_to: mail.to,
    p_subject: mail.subject,
    p_provider: out.provider,
  });
  if (error) return { ok: false, error: REFUSED[error.code] ?? "That didn't work. Try again." };

  try {
    // Keyed on the version, not this attempt: a retry after a timeout cannot send it twice.
    const { id } = await out.send({ ...mail, idempotencyKey: `${documentId}:${String(version)}` });
    await supabase.rpc("finish_email_send", { p_send_id: sendId, p_provider_id: id });
    return { ok: true, to: mail.to };
  } catch (e) {
    await supabase.rpc("finish_email_send", {
      p_send_id: sendId,
      p_provider_id: "",
      p_error: e instanceof Error ? e.message : "send failed",
    });
    return {
      ok: false,
      error: "The email couldn't be confirmed as sent. Try again; it won't go out twice.",
    };
  }
}
