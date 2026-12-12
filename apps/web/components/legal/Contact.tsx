import { env } from "@/lib/env";

/** The contact line on the legal pages: the support address, or a fallback that never fails. */
export function ContactLine({ lead }: { lead: string }) {
  const contact = env.supportEmail();
  return contact ? (
    <p>
      {lead}{" "}
      <a
        href={`mailto:${contact}`}
        className="text-accent underline underline-offset-2 hover:decoration-2"
      >
        {contact}
      </a>
      .
    </p>
  ) : (
    <p>{lead} reply to any email you have had from Applyvue.</p>
  );
}
