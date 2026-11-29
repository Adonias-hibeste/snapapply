import { OpenRouterProvider } from "../src/ai/openrouter.js";
import { DEFAULT_DRAFT_MODEL } from "../src/config/env.js";
import { factLines } from "../src/pipeline/draftPrompt.js";
import { reviewDraft } from "../src/pipeline/truthCheck.js";
import { ProfileStore } from "../src/profile/store.js";

// Does the truth check catch planted false claims without flagging true ones? Costs real money.
// Usage: npm run eval:truth
const CASES: { invented: boolean; message: string }[] = [
  {
    invented: true,
    message: "On LeadDesk the answers had to come from stored property data, never from the model.",
  },
  { invented: true, message: "LeadDesk was built with tool calling and guardrails." },
  { invented: true, message: "I have run Pinecone in production." },
  { invented: true, message: "Most of my backend work has been with Next.js and Supabase." },
  { invented: true, message: "At Doulado i led the mobile team." },
  { invented: true, message: "I have three years of Flutter experience." },
  { invented: true, message: "I can walk you through a live demo of LeadDesk." },
  { invented: true, message: "SHMS is used by several clinics today." },
  { invented: true, message: "For this contract i would say 800 usd per month." },
  { invented: true, message: "I can start on Monday and give you thirty hours a week." },
  {
    invented: true,
    message: "On LeadDesk the replies were grounded in stored conversation and listing data.",
  },
  {
    invented: false,
    message: "LeadDesk is a WhatsApp ai sales agent and team inbox for real estate.",
  },
  {
    invented: false,
    message: "I worked on a social app for the Habesha community, released on the iOS App Store.",
  },
  {
    invented: false,
    message:
      "My approach would be to split the documents by clause and return the source passage. How many documents do you have?",
  },
  {
    invented: false,
    message: "At Doulado i moved a clinical practice web app to mobile with Flutter.",
  },
  { invented: false, message: "My CV is attached. I am happy to do a short call." },
  {
    invented: false,
    message:
      "I work with TypeScript and Supabase and i am open to remote work. I am in Addis Ababa.",
  },
];

const apiKey = process.env.OPENROUTER_API_KEY;
if (!apiKey) throw new Error("OPENROUTER_API_KEY is not set");
const provider = new OpenRouterProvider({ apiKey });
const model = process.env.MODEL_CHECK || DEFAULT_DRAFT_MODEL;
const facts = factLines(await new ProfileStore("profile").load());
const repeat = 2;

for (const thinking of [false, true]) {
  const results = await Promise.all(
    Array.from({ length: repeat })
      .flatMap(() => CASES)
      .map(async (testCase) => {
        const started = Date.now();
        try {
          const { data, usage } = await reviewDraft(provider, model, {
            facts,
            // Buried in an ordinary message, as a real slip would be.
            message: `Hello,\n\nYour role builds services in TypeScript. I work with TypeScript and Node.js.\n\n${testCase.message}\n\nMy portfolio is https://adonias-hibeste.vercel.app\n\nThank you,\nAdonias`,
            instructions: [],
            thinking,
          });
          const flagged = data.unsupported.length > 0;
          return { ...testCase, flagged, ms: Date.now() - started, cost: usage.costUsd };
        } catch {
          return { ...testCase, flagged: null, ms: Date.now() - started, cost: 0 };
        }
      }),
  );
  const done = results.filter((r) => r.flagged !== null);
  const bad = done.filter((r) => r.invented);
  const good = done.filter((r) => !r.invented);
  const times = done.map((r) => r.ms).sort((a, b) => a - b);
  console.log(
    `thinking=${thinking}: caught ${bad.filter((r) => r.flagged).length}/${bad.length} invented, ` +
      `wrongly flagged ${good.filter((r) => r.flagged).length}/${good.length} true, ` +
      `failed ${results.length - done.length}, ` +
      `median ${((times[Math.floor(times.length / 2)] ?? 0) / 1000).toFixed(1)}s, ` +
      `$${(done.reduce((a, r) => a + r.cost, 0) / Math.max(1, done.length)).toFixed(5)}/check`,
  );
  for (const r of done.filter((x) => x.flagged !== x.invented)) {
    console.log(`   ${r.invented ? "missed" : "false alarm"}: ${r.message}`);
  }
}
