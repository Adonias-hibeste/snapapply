import { parseArgs } from "node:util";
import { OpenRouterProvider } from "@applyvue/ai/openrouter";
import { DEFAULT_DRAFT_MODEL, DEFAULT_EXTRACT_MODEL } from "../src/config/env.js";
import { buildChecklist } from "@applyvue/core/pipeline/checklist";
import { generateDraft } from "@applyvue/ai/pipeline/draft";
import { extractJob } from "@applyvue/ai/pipeline/extract";
import { CHANNELS, type Channel } from "@applyvue/core/pipeline/schema";
import { ProfileStore } from "@applyvue/core/profile/store";
import { FileDocs } from "@applyvue/db/fileDocs";
import { loadFixtures } from "./fixtures.js";

const { positionals } = parseArgs({
  args: process.argv.slice(2).filter((a) => a !== "--"),
  allowPositionals: true,
});

const apiKey = process.env.OPENROUTER_API_KEY;
if (!apiKey) throw new Error("OPENROUTER_API_KEY is not set");
const provider = new OpenRouterProvider({ apiKey });
const draftModel = process.env.MODEL_DRAFT || DEFAULT_DRAFT_MODEL;
const profile = await new ProfileStore(new FileDocs(process.env.PROFILE_DIR || "profile")).load();
const fixtures = loadFixtures();

let previousOpening: string | undefined;
for (const target of positionals.length ? positionals : ["email-backend"]) {
  const [id, override] = target.split(":");
  const fixture = fixtures.find((f) => f.id === id);
  if (!fixture) throw new Error(`No fixture called ${String(id)}`);

  const extraction = await extractJob(
    provider,
    process.env.MODEL_EXTRACT || DEFAULT_EXTRACT_MODEL,
    {
      text: fixture.text,
      ...(fixture.note ? { note: fixture.note } : {}),
    },
  );
  const channel: Channel = CHANNELS.find((c) => c === override) ?? extraction.data.channel;

  const started = Date.now();
  const result = await generateDraft(
    {
      provider,
      draftModel,
      checkModel: process.env.MODEL_CHECK || draftModel,
      connectionNoteLimit: 200,
    },
    { job: extraction.data, kind: "application", channel, profile, previousOpening },
  );
  previousOpening = result.opening;

  const seconds = ((Date.now() - started) / 1000).toFixed(1);
  const cost = (result.usage.costUsd + extraction.usage.costUsd).toFixed(4);
  console.log(`\n===== ${fixture.id} [${channel}] rounds=${result.rounds} ${seconds}s $${cost}`);
  if (result.content.subject) console.log(`Subject: ${result.content.subject}`);
  console.log(result.content.body);
  for (const a of result.content.form_answers)
    console.log(`Q${a.number} ${a.question}\n  ${a.answer}`);
  console.log("gaps:", result.content.gaps);
  console.log("unresolved:", result.unresolved);
  console.log("checklist:", buildChecklist(extraction.data, channel, "application", profile));
}
