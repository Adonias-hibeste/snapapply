// Privacy policy (M6 step 6, D82). Public, no sign-in. The provider table comes from
// @applyvue/core/providers, so adding a service there updates this page.
import type { Metadata } from "next";
import Link from "next/link";
import { LogoMark } from "@applyvue/ui/Logo";
import { PROVIDERS } from "@applyvue/core/providers";
import { env } from "@/lib/env";

export const metadata: Metadata = {
  title: "Privacy",
  description: "What Applyvue collects, why, who processes it, and how to export or delete it.",
};

const UPDATED = "12 December 2026";

function H({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <h2 id={id} className="mt-10 scroll-mt-6 text-heading font-semibold tracking-[-0.01em]">
      {children}
    </h2>
  );
}

export default function PrivacyPage() {
  const contact = env.supportEmail();
  return (
    <main className="mx-auto w-full max-w-3xl px-5 py-10 text-body leading-relaxed [&_li]:mt-1.5 [&_p]:mt-3 [&_ul]:mt-3 [&_ul]:list-disc [&_ul]:pl-5">
      <Link
        href="/"
        className="inline-flex items-center gap-2 text-small text-muted hover:text-text"
      >
        <LogoMark size={22} /> Applyvue
      </Link>
      <h1 className="mt-6 text-display font-semibold tracking-[-0.02em]">Privacy</h1>
      <p className="text-small text-muted">Last updated {UPDATED}</p>

      <p>
        Applyvue helps freelancers turn job posts into applications, proposals and deals. This page
        says what we collect, why, who else processes it, how long we keep it, and how you take it
        with you or delete it. The short version: your content is used to run Applyvue for you, is
        never sold or used for ads, and is never used to train AI models.
      </p>

      <H id="collect">What we collect</H>
      <ul>
        <li>
          <strong>Your account:</strong> email address, name if you add it, sign-in sessions (with
          the browser and IP address, so you can see and end them), and your authenticator app if
          you turn on two-factor sign-in.
        </li>
        <li>
          <strong>What you add:</strong> job posts and screenshots, applications and drafts,
          follow-ups, your library (facts, projects, CVs, reviews, images), voice samples, brand
          settings, deal packs, comments and signatures.
        </li>
        <li>
          <strong>Your clients&apos; details, when you share with them:</strong> on a proof page we
          count views with a keyed fingerprint of the address and browser that cannot be turned back
          into either. On a deal page we keep what the client gives: name, email, comments, chosen
          add-ons and, when they sign, the signature with its time, IP address and browser as
          evidence. Please tell your clients you use Applyvue.
        </li>
        <li>
          <strong>Billing:</strong> your plan and its status. Paddle handles the payment itself.
        </li>
        <li>
          <strong>Usage records:</strong> monthly counts for plan limits, and for each AI request
          the task, model, token counts, cost and timing. These records hold no content.
        </li>
        <li>
          <strong>A security log:</strong> important actions (sign-ins, plan changes, exports,
          signatures) with time, IP address and browser.
        </li>
      </ul>

      <H id="use">How we use it</H>
      <ul>
        <li>
          To run Applyvue for you: store your work, write drafts, send what you ask us to send.
        </li>
        <li>
          Drafts are built only from facts in your library. Nothing is sent on your behalf on other
          platforms; an email goes out only after you click Send, plus reminders and notices you
          turned on.
        </li>
        <li>To keep accounts safe, enforce plan limits and fix problems.</li>
        <li>We do not sell data, show ads, or use your content to train AI models.</li>
      </ul>

      <H id="ai">AI</H>
      <p>
        When you use an AI feature, the text or image the task needs is sent through OpenRouter to a
        model host. We only allow hosts that keep no data once they answer and do not train on it.
        Payment instructions on a deal are never sent to AI. Our own logs record ids and counts,
        never drafts or messages.
      </p>

      <H id="providers">Who processes it</H>
      <p>These services process data for us, only to provide Applyvue:</p>
      {/* Phones: one card per service, so nothing scrolls sideways. */}
      <ul className="!mt-4 !list-none space-y-3 !pl-0 sm:hidden">
        {PROVIDERS.map((p) => (
          <li key={p.name} className="rounded-card border border-border p-3 text-small">
            <a href={p.policyUrl} rel="noopener noreferrer" className="font-medium hover:underline">
              {p.name}
            </a>
            <p className="!mt-1">{p.purpose}</p>
            <p className="!mt-1 text-muted">Receives: {p.receives}</p>
            <p className="!mt-1 text-muted">When: {p.when}</p>
          </li>
        ))}
      </ul>
      <div className="mt-4 hidden overflow-x-auto rounded-card border border-border sm:block">
        <table className="w-full min-w-[40rem] text-left text-small">
          <thead className="bg-surface-2 text-muted">
            <tr>
              <th scope="col" className="p-3 font-medium">
                Service
              </th>
              <th scope="col" className="p-3 font-medium">
                What for
              </th>
              <th scope="col" className="p-3 font-medium">
                What it receives
              </th>
              <th scope="col" className="p-3 font-medium">
                When
              </th>
            </tr>
          </thead>
          <tbody>
            {PROVIDERS.map((p) => (
              <tr key={p.name} className="border-t border-border align-top">
                <th scope="row" className="p-3 font-medium">
                  <a href={p.policyUrl} rel="noopener noreferrer" className="hover:underline">
                    {p.name}
                  </a>
                </th>
                <td className="p-3">{p.purpose}</td>
                <td className="p-3">{p.receives}</td>
                <td className="p-3 text-muted">{p.when}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-small text-muted">
        Each name links to that service&apos;s own privacy policy. Some of them store data outside
        your country; they protect it under their own terms and the safeguards the law requires.
      </p>

      <H id="keep">How long we keep it</H>
      <ul>
        <li>Your account and content: until you delete them or your account.</li>
        <li>Data exports: deleted seven days after they are made.</li>
        <li>Sign-in and signing codes: minutes. Telegram linking codes: until used or expired.</li>
        <li>
          When you delete your account, everything is deleted at once: rows, files, exports and the
          sign-in. We keep only a record that a deletion happened, with counts and no identity. Our
          database provider&apos;s backups roll off on their own schedule. Paddle keeps billing
          records for as long as tax law requires.
        </li>
        <li>
          Signed deals belong to both you and your client. If you delete your account, your client
          keeps the signed copies emailed to them.
        </li>
      </ul>

      <H id="rights">Your choices</H>
      <ul>
        <li>
          <strong>See and correct:</strong> everything is editable in the app, and your profile in{" "}
          <Link
            href="/app/settings#profile"
            className="text-accent underline underline-offset-2 hover:decoration-2"
          >
            Settings
          </Link>
          .
        </li>
        <li>
          <strong>Take it with you:</strong>{" "}
          <Link
            href="/app/settings#data"
            className="text-accent underline underline-offset-2 hover:decoration-2"
          >
            Export your data
          </Link>{" "}
          as a zip of JSON files and your original files.
        </li>
        <li>
          <strong>Delete:</strong>{" "}
          <Link
            href="/app/settings#data"
            className="text-accent underline underline-offset-2 hover:decoration-2"
          >
            Delete your account
          </Link>{" "}
          at any time.
        </li>
        <li>
          <strong>Emails:</strong> reminder emails can be turned off in Settings.
        </li>
        <li>
          For anything else, or a request under your local privacy law, write to us at the address
          below. We answer within 30 days.
        </li>
      </ul>

      <H id="security">Security</H>
      <p>
        Connections are encrypted. Files sit in private storage and open only through short-lived
        signed links. Every row is limited to its own workspace in the database itself. Two-factor
        sign-in is available, and a fresh code is needed to delete an account.
      </p>

      <H id="cookies">Cookies</H>
      <p>
        We use only the cookies sign-in needs. Your browser also remembers your theme and tracker
        view. There are no analytics, advertising or tracking cookies.
      </p>

      <H id="changes">Changes</H>
      <p>
        If this page changes in a way that matters, we will say so in the app or by email before it
        takes effect. The date at the top shows the last change.
      </p>

      <H id="contact">Contact</H>
      {contact ? (
        <p>
          Privacy questions and data requests:{" "}
          <a
            href={`mailto:${contact}`}
            className="text-accent underline underline-offset-2 hover:decoration-2"
          >
            {contact}
          </a>
          .
        </p>
      ) : (
        <p>Privacy questions and data requests: reply to any email you have had from Applyvue.</p>
      )}
    </main>
  );
}
