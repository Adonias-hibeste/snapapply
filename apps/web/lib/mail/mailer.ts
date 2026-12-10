import "server-only";
import { env } from "../env";

export interface Mail {
  /** Shown as "<name> via Applyvue"; the address is always the app's own. */
  fromName: string;
  to: string;
  replyTo: string;
  subject: string;
  text: string;
  html: string;
  /** The same key never sends twice, even if a request is retried. */
  idempotencyKey: string;
}

export interface Mailer {
  provider: "resend" | "mailpit";
  send(mail: Mail): Promise<{ id: string }>;
}

const TIMEOUT_MS = 15_000;

/** A display name that cannot break the From header. */
const displayName = (name: string) =>
  `${
    name
      .replace(/[^\p{L}\p{N} .'-]/gu, "")
      .trim()
      .slice(0, 60) || "A freelancer"
  } via Applyvue`;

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
        reply_to: mail.replyTo,
        subject: mail.subject,
        text: mail.text,
        html: mail.html,
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const json = (await res.json().catch(() => null)) as { id?: string; name?: string } | null;
    if (!res.ok || !json?.id)
      throw new Error(`resend ${String(res.status)} ${json?.name ?? ""}`.trim());
    return { id: json.id };
  }
}

/** Local only: Mailpit catches everything, nothing leaves the machine. */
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
        ReplyTo: [{ Email: mail.replyTo }],
        Subject: mail.subject,
        Text: mail.text,
        HTML: mail.html,
        Headers: { "Idempotency-Key": mail.idempotencyKey },
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const json = (await res.json().catch(() => null)) as { ID?: string } | null;
    if (!res.ok || !json?.ID) throw new Error(`mailpit ${String(res.status)}`);
    return { id: json.ID };
  }
}

export function mailer(): Mailer {
  return env.mailLive()
    ? new ResendMailer(env.resendKey(), env.mailFrom())
    : new MailpitMailer(env.mailpitUrl(), env.mailFrom());
}
