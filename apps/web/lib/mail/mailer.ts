import "server-only";
import { createMailer, type Mailer } from "@applyvue/core/mail";
import { env } from "../env";

export type { Mail, Mailer } from "@applyvue/core/mail";

export function mailer(): Mailer {
  return createMailer({
    live: env.mailLive(),
    resendKey: env.mailLive() ? env.resendKey() : "",
    from: env.mailFrom(),
    mailpitUrl: env.mailLive() ? "" : env.mailpitUrl(),
  });
}
