// Terms of service (M7 step 4, D87). Plain language. The operator's legal name and the governing
// law come from LEGAL_NAME and LEGAL_COUNTRY once the owner has them.
import type { Metadata } from "next";
import Link from "next/link";
import { PRO_PRICE } from "@applyvue/core/plans";
import { ContactLine } from "@/components/legal/Contact";
import { LegalH, LegalPage } from "@/components/legal/LegalPage";
import { env } from "@/lib/env";

export const metadata: Metadata = {
  title: "Terms",
  description:
    "The terms for using Applyvue: accounts, your content, AI drafts, plans and payment.",
};

const LINK = "text-accent underline underline-offset-2 hover:decoration-2";

export default function TermsPage() {
  const operator = env.legalName();
  const country = env.legalCountry();
  return (
    <LegalPage title="Terms" updated="12 December 2026">
      <p>
        These terms are the agreement between you and {operator ?? "the people who run Applyvue"}{" "}
        (&quot;we&quot;) for using Applyvue. By creating an account you accept them. They are
        written to be read; if anything is unclear, ask us.
      </p>

      <LegalH id="service">The service</LegalH>
      <p>
        Applyvue helps freelancers capture job posts, write applications and proposals from their
        own facts, follow up, and send clients a deal pack (budget, timeline, contract) to accept
        and sign. It runs on the web and through a Telegram bot.
      </p>

      <LegalH id="account">Your account</LegalH>
      <ul>
        <li>You must be 18 or older and give an email address you control.</li>
        <li>
          One person per account. Keep your sign-in safe; turning on two-factor sign-in is a good
          idea.
        </li>
        <li>You are responsible for what happens in your account.</li>
      </ul>

      <LegalH id="content">Your content</LegalH>
      <ul>
        <li>
          What you add (posts, CVs, facts, drafts, deals) stays yours. You give us permission to
          store and process it only to run Applyvue for you, as the{" "}
          <Link href="/privacy" className={LINK}>
            privacy policy
          </Link>{" "}
          describes.
        </li>
        <li>Only add content you have the right to use, including your clients&apos; details.</li>
        <li>You can export or delete everything at any time in Settings.</li>
      </ul>

      <LegalH id="ai">AI drafts and documents</LegalH>
      <ul>
        <li>
          Drafts are built from the facts in your library, but AI can still make mistakes. Read
          everything before you send it: what you send is your message.
        </li>
        <li>
          Applyvue never sends on your behalf on other platforms. Email from Applyvue goes out only
          when you click Send, plus the reminders and notices you turn on.
        </li>
        <li>
          Contract templates, clause notes and e-signatures are tools, not legal advice. Whether a
          contract or signature is right and enforceable for you depends on your situation; ask a
          lawyer when it matters.
        </li>
      </ul>

      <LegalH id="use">Fair use</LegalH>
      <p>Don&apos;t use Applyvue to:</p>
      <ul>
        <li>send spam, mislead people, or claim experience you do not have;</li>
        <li>break the law or the rules of the platforms you apply on;</li>
        <li>
          try to get around plan limits, rate limits or security, or reach other people&apos;s data;
        </li>
        <li>copy, resell or overload the service, or scrape it.</li>
      </ul>

      <LegalH id="plans">Plans and payment</LegalH>
      <ul>
        <li>Free has monthly limits shown on the home page and in Settings.</li>
        <li>
          Pro costs ${PRO_PRICE.monthly} a month or ${PRO_PRICE.yearly} a year, plus any tax shown
          at checkout. Paddle sells it to you as the seller of record, so Paddle&apos;s buyer terms
          also apply to the purchase.
        </li>
        <li>
          Pro renews until you cancel. Cancel any time in Settings; you keep Pro to the end of the
          paid period. Refunds follow the{" "}
          <Link href="/refunds" className={LINK}>
            refund policy
          </Link>
          .
        </li>
        <li>If prices change, we tell you at least 30 days before your next renewal.</li>
      </ul>

      <LegalH id="availability">Availability and changes</LegalH>
      <p>
        We work to keep Applyvue running and your data safe, but we can&apos;t promise it will never
        be down or never change. If we remove a paid feature you rely on, you can cancel and get a
        refund for the unused part of your plan.
      </p>

      <LegalH id="ending">Ending</LegalH>
      <ul>
        <li>You can delete your account at any time in Settings.</li>
        <li>
          We may suspend or close an account that breaks these terms, after a warning when one is
          reasonable. If we close a paid account without a breach, we refund the unused part.
        </li>
      </ul>

      <LegalH id="liability">Liability</LegalH>
      <p>
        Applyvue is provided as it is. As far as the law allows, we are not liable for indirect
        losses (such as lost work or profit), and our total liability is limited to what you paid us
        in the 12 months before the claim. Nothing here limits liability that the law does not allow
        to be limited, or your rights as a consumer.
      </p>

      <LegalH id="law">Law and changes to these terms</LegalH>
      <p>
        These terms are governed by the law of{" "}
        {country ?? "the country where Applyvue's operator is based"}. If they change in a way that
        matters, we tell you in the app or by email before the change takes effect.
      </p>

      <LegalH id="contact">Contact</LegalH>
      <ContactLine lead="Questions about these terms:" />
    </LegalPage>
  );
}
