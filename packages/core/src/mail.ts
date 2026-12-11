/** Sending mail through Resend (production) or Mailpit (local). Used by the web app and worker. */

export interface Mail {
  /** Shown as "<name> via Applyvue"; empty for the app's own messages ("Applyvue"). */
  fromName: string;
  to: string;
  replyTo?: string | undefined;
  subject: string;
  text: string;
  html: string;
  /** The same key never sends twice, even if a request is retried. */
  idempotencyKey: string;
  /** Small files: a signed PDF, or text such as HTML. */
  attachments?: MailAttachment[] | undefined;
}

export interface MailAttachment {
  filename: string;
  /** Text (sent as UTF-8) or bytes. */
  content: string | Uint8Array;
  contentType: string;
}

const base64 = (content: string | Uint8Array) =>
  (typeof content === "string" ? Buffer.from(content, "utf8") : Buffer.from(content)).toString(
    "base64",
  );

export interface Mailer {
  provider: "resend" | "mailpit";
  send(mail: Mail): Promise<{ id: string }>;
}

export interface MailConfig {
  /** Resend when true; Mailpit, which keeps everything on this machine, otherwise. */
  live: boolean;
  resendKey: string;
  from: string;
  mailpitUrl: string;
}

const TIMEOUT_MS = 15_000;

/** A display name that cannot break the From header. */
export function displayName(name: string): string {
  const clean = name
    .replace(/[^\p{L}\p{N} .'-]/gu, "")
    .trim()
    .slice(0, 60);
  return clean ? `${clean} via Applyvue` : "Applyvue";
}

class ResendMailer implements Mailer {
  provider = "resend" as const;
  constructor(
    private key: string,
    private from: string,
  ) {}
  async send(mail: Mail) {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        authorization: `Bearer ${this.key}`,
        "content-type": "application/json",
        "idempotency-key": mail.idempotencyKey,
      },
      body: JSON.stringify({
        from: `${displayName(mail.fromName)} <${this.from}>`,
        to: [mail.to],
        ...(mail.replyTo ? { reply_to: mail.replyTo } : {}),
        subject: mail.subject,
        text: mail.text,
        html: mail.html,
        ...(mail.attachments?.length
          ? {
              attachments: mail.attachments.map((a) => ({
                filename: a.filename,
                content: base64(a.content),
                content_type: a.contentType,
              })),
            }
          : {}),
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const json = (await res.json().catch(() => null)) as { id?: string; name?: string } | null;
    if (!res.ok || !json?.id)
      throw new Error(`resend ${String(res.status)} ${json?.name ?? ""}`.trim());
    return { id: json.id };
  }
}

class MailpitMailer implements Mailer {
  provider = "mailpit" as const;
  constructor(
    private url: string,
    private from: string,
  ) {}
  async send(mail: Mail) {
    const res = await fetch(`${this.url}/api/v1/send`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        From: { Email: this.from, Name: displayName(mail.fromName) },
        To: [{ Email: mail.to }],
        ...(mail.replyTo ? { ReplyTo: [{ Email: mail.replyTo }] } : {}),
        Subject: mail.subject,
        Text: mail.text,
        HTML: mail.html,
        ...(mail.attachments?.length
          ? {
              Attachments: mail.attachments.map((a) => ({
                Filename: a.filename,
                Content: base64(a.content),
                ContentType: a.contentType,
              })),
            }
          : {}),
        Headers: { "Idempotency-Key": mail.idempotencyKey },
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const json = (await res.json().catch(() => null)) as { ID?: string } | null;
    if (!res.ok || !json?.ID) throw new Error(`mailpit ${String(res.status)}`);
    return { id: json.ID };
  }
}

export function createMailer(config: MailConfig): Mailer {
  return config.live
    ? new ResendMailer(config.resendKey, config.from)
    : new MailpitMailer(config.mailpitUrl, config.from);
}

/** Escapes text for HTML email bodies. */
export const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => `&#${String(c.charCodeAt(0))};`);
