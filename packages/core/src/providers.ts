/**
 * Every outside service that receives users' content or personal data (M6 step 6, D82). The
 * privacy page renders this list; add a row here before sending data anywhere new.
 */
export interface Provider {
  name: string;
  /** What we use it for. */
  purpose: string;
  /** What it receives. */
  receives: string;
  /** When it is used: always, or only with a feature. */
  when: string;
  policyUrl: string;
}

export const PROVIDERS: readonly Provider[] = [
  {
    name: "Supabase",
    purpose: "Database, file storage and sign-in",
    receives:
      "Everything you store in Applyvue: your account, jobs, drafts, library, deals, uploaded files and signed copies",
    when: "Always",
    policyUrl: "https://supabase.com/privacy",
  },
  {
    name: "OpenRouter",
    purpose: "Sends AI requests to a model host",
    receives:
      "The text and images a task needs: a job post or screenshot, the library facts and samples used for a draft, the text you ask to edit, deal details (never payment instructions)",
    when: "Only with AI features",
    policyUrl: "https://openrouter.ai/privacy",
  },
  {
    name: "AI model hosts (through OpenRouter)",
    purpose: "Run the AI model",
    receives:
      "The same request as OpenRouter. We only allow hosts that keep no data after answering and never train on it",
    when: "Only with AI features",
    policyUrl: "https://openrouter.ai/docs/features/zdr",
  },
  {
    name: "Resend",
    purpose: "Sends email",
    receives:
      "Recipient address, subject, message and attachments: proposals you choose to send, reminders, deal links, signing codes and signed copies",
    when: "Each time an email is sent",
    policyUrl: "https://resend.com/legal/privacy-policy",
  },
  {
    name: "Paddle",
    purpose: "Payments and invoices, as the seller of record",
    receives:
      "Your email, country and payment details. Card details go to Paddle only; we never see them",
    when: "If you upgrade to Pro",
    policyUrl: "https://www.paddle.com/legal/privacy",
  },
  {
    name: "Telegram",
    purpose: "The Applyvue bot",
    receives: "What you send the bot and its replies",
    when: "If you link Telegram",
    policyUrl: "https://telegram.org/privacy",
  },
  {
    name: "Google",
    purpose: "Sign in with Google",
    receives: "Google tells us your email address and name",
    when: "If you sign in with Google",
    policyUrl: "https://policies.google.com/privacy",
  },
  {
    name: "Vercel",
    purpose: "Hosts the web app",
    receives: "Requests to the app, with your IP address and browser",
    when: "Always",
    policyUrl: "https://vercel.com/legal/privacy-policy",
  },
  {
    name: "Render",
    purpose: "Runs the bot and the background worker",
    receives: "The work they do passes through, and logs with ids and counts only",
    when: "Always",
    policyUrl: "https://render.com/privacy",
  },
];
