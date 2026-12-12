// Refund policy (M7 step 4, D87): 14 days for a full refund of a first payment, then cancel
// anytime with no partial refunds. Paddle, the seller of record, makes the refund.
import type { Metadata } from "next";
import Link from "next/link";
import { PRO_PRICE } from "@applyvue/core/plans";
import { ContactLine } from "@/components/legal/Contact";
import { LegalH, LegalPage } from "@/components/legal/LegalPage";

export const metadata: Metadata = {
  title: "Refunds",
  description: "Applyvue Pro: a full refund within 14 days of your first payment.",
};

const LINK = "text-accent underline underline-offset-2 hover:decoration-2";

export default function RefundsPage() {
  return (
    <LegalPage title="Refunds" updated="12 December 2026">
      <p>
        Applyvue Pro costs ${PRO_PRICE.monthly} a month or ${PRO_PRICE.yearly} a year. If it is not
        right for you, you can have your money back.
      </p>

      <LegalH id="window">14 days, full refund</LegalH>
      <ul>
        <li>
          Ask within 14 days of your <strong>first payment</strong> for Pro, monthly or yearly, and
          you get all of it back. No reason needed.
        </li>
        <li>Your account goes back to the Free plan. Nothing you made is deleted.</li>
      </ul>

      <LegalH id="after">After 14 days</LegalH>
      <ul>
        <li>
          Cancel at any time from{" "}
          <Link href="/app/settings#plan" className={LINK}>
            Settings, Plan and billing
          </Link>
          . You keep Pro until the end of the period you paid for, and you are not charged again.
        </li>
        <li>We do not give partial refunds for the rest of a month or year.</li>
        <li>
          If you were charged by mistake (twice, or after you cancelled), tell us and we will refund
          it in full.
        </li>
      </ul>

      <LegalH id="how">How to ask</LegalH>
      <p>
        Payments are handled by Paddle, the seller of record, so the refund comes from Paddle to the
        card or account you paid with, usually within 5 to 10 working days. You can ask through the
        link in your Paddle receipt, at{" "}
        <a href="https://paddle.net" rel="noopener noreferrer" className={LINK}>
          paddle.net
        </a>
        , or by writing to us.
      </p>
      <ContactLine lead="Refund questions:" />

      <LegalH id="rights">Your rights</LegalH>
      <p>
        This policy adds to your rights under the consumer law where you live; it never takes them
        away.
      </p>
    </LegalPage>
  );
}
