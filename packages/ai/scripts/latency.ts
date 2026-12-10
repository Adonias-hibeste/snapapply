// Measures quick-edit latency: time to the first words and to the whole edit, p50 and p90.
// M3's target: first words under 700 ms and a paragraph under 2 s, both at p50.
// Free stand-in by default; --live calls OpenRouter with MODEL_QUICK (costs money, ask first).
//   pnpm latency:v1 [--live] [--runs 12]
import { OpenRouterProvider } from "../src/openrouter.js";
import { quickEdit, type QuickAction } from "../src/edit/quickEdit.js";
import { StandInEditor } from "../src/edit/standIn.js";
import type { StreamingProvider } from "../src/provider.js";

const args = process.argv.slice(2);
const live = args.includes("--live");
const runs = Number(args[args.indexOf("--runs") + 1]) || 12;
const model = process.env.MODEL_QUICK ?? "deepseek/deepseek-v4.1-flash";
const apiKey = process.env.OPENROUTER_API_KEY;
if (live && !apiKey) throw new Error("--live needs OPENROUTER_API_KEY in .env");

const provider: StreamingProvider = live
  ? new OpenRouterProvider({ apiKey: apiKey ?? "", timeoutMs: 30_000 })
  : new StandInEditor();

// Made-up passages the length of a proposal paragraph.
const PASSAGES = [
  "I think I could probably help with your booking app. Last year I built ClinicQueue, a Flutter app for a dental clinic where patients book a visit and see their place in the waiting room queue. It uses Supabase for the data and sends a reminder the day before.",
  "Hello, I read your post about the delivery app and it fits work I have done. I built the rider and customer apps in Flutter, with live tracking on a map, and the admin panel in Next.js. I would start with the order flow, since that is where most of the bugs usually are.",
  "Thanks for the quick reply. Yes, I can do the first milestone in two weeks. I will send a short demo video at the end of each week so you can see the progress and ask for changes early, before they get expensive.",
];
const ACTIONS: QuickAction[] = [
  "shorter",
  "clearer",
  "confident",
  "friendlier",
  "grammar",
  "simpler",
];

const pct = (values: number[], p: number) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))] ?? NaN;
};

const first: number[] = [];
const total: number[] = [];
let cost = 0;
let failed = 0;
for (let i = 0; i < runs; i++) {
  const action = ACTIONS[i % ACTIONS.length] ?? "shorter";
  const text = PASSAGES[i % PASSAGES.length] ?? "";
  try {
    for await (const e of quickEdit({ provider, model, banned: [] }, { action, text })) {
      if (e.type !== "done") continue;
      if (e.firstTokenMs !== null) first.push(e.firstTokenMs);
      total.push(e.latencyMs);
      cost += e.usage.costUsd;
      console.log(
        `${String(i + 1).padStart(2)} ${action.padEnd(10)} first ${e.firstTokenMs ?? "-"} ms, all ${e.latencyMs} ms`,
      );
    }
  } catch (error) {
    failed++;
    console.log(
      `${String(i + 1).padStart(2)} ${action.padEnd(10)} failed: ${(error as Error).message}`,
    );
  }
}

const ms = (n: number) => `${Math.round(n)} ms`;
console.log(
  `\n${live ? model : "stand-in"}, ${total.length} of ${runs} runs${failed ? `, ${failed} failed` : ""}`,
);
console.log(
  `first words: p50 ${ms(pct(first, 50))}, p90 ${ms(pct(first, 90))} (target p50 < 700 ms)`,
);
console.log(
  `whole edit:  p50 ${ms(pct(total, 50))}, p90 ${ms(pct(total, 90))} (target p50 < 2000 ms)`,
);
if (live) console.log(`cost: $${cost.toFixed(5)}`);
