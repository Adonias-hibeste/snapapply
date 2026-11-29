import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { OpenRouterProvider } from "../src/ai/openrouter.js";
import { draftText } from "../src/checks/index.js";
import { findContractions, words } from "../src/checks/text.js";
import { DEFAULT_DRAFT_MODEL, DEFAULT_EXTRACT_MODEL } from "../src/config/env.js";
import { channelSpec } from "../src/pipeline/channelSpecs.js";
import { questionsFor } from "../src/pipeline/clarify.js";
import { generateDraft, questionsToAnswer } from "../src/pipeline/draft.js";
import { extractJob } from "../src/pipeline/extract.js";
import { findBanned } from "../src/profile/banned.js";
import { ProfileStore } from "../src/profile/store.js";
import { loadFixtures, type Fixture } from "./fixtures.js";
import { scoreExtraction } from "./score.js";

// End to end on every fixture with a fictional profile. Costs real money.
// Usage: npm run eval
const apiKey = process.env.OPENROUTER_API_KEY;
if (!apiKey) throw new Error("OPENROUTER_API_KEY is not set");
const provider = new OpenRouterProvider({ apiKey });
const extractModel = process.env.MODEL_EXTRACT || DEFAULT_EXTRACT_MODEL;
const draftModel = process.env.MODEL_DRAFT || DEFAULT_DRAFT_MODEL;
const checkModel = process.env.MODEL_CHECK || draftModel;
const profile = await new ProfileStore(join(import.meta.dirname, "profile")).load();
const CONNECTION_NOTE_LIMIT = 200;

type Mark = boolean | null;

interface Row {
  id: string;
  passedFields: number;
  totalFields: number;
  asks: boolean;
  required: Mark;
  length: Mark;
  banned: Mark;
  style: Mark;
  supported: Mark;
  rounds: number | null;
  seconds: number;
  costUsd: number;
  error?: string;
}

async function evaluate(fixture: Fixture): Promise<Row> {
  const started = Date.now();
  const row: Row = {
    id: fixture.id,
    passedFields: 0,
    totalFields: 0,
    asks: false,
    required: null,
    length: null,
    banned: null,
    style: null,
    supported: null,
    rounds: null,
    seconds: 0,
    costUsd: 0,
  };
  try {
    const extraction = await extractJob(provider, extractModel, {
      text: fixture.text,
      ...(fixture.note ? { note: fixture.note } : {}),
    });
    const job = extraction.data;
    const score = scoreExtraction(job, fixture);
    row.passedFields = score.passed;
    row.totalFields = score.total;
    row.costUsd += extraction.usage.costUsd;
    row.asks = questionsFor(job).length > 0;

    // Posts that need an answer from the owner are not drafted, as in the bot.
    if (job.input_kind === "job_post" && !row.asks) {
      const result = await generateDraft(
        { provider, draftModel, checkModel, connectionNoteLimit: CONNECTION_NOTE_LIMIT },
        { job, kind: "application", channel: job.channel, profile },
      );
      const { content } = result;
      const text = draftText(content);
      const spec = channelSpec("application", job.channel, {
        connectionNoteLimit: CONNECTION_NOTE_LIMIT,
      });
      const body = content.body.trim();
      // Codes are judged against the hand-written labels, not the model's own reading.
      const questions = questionsToAnswer(job, job.channel);
      row.required =
        fixture.expected.codes.every((code) => text.includes(code)) &&
        questions.length >= (fixture.expected.screening_questions ?? 0) &&
        questions.every((_, i) => content.form_answers.some((a) => a.number === i + 1));
      row.length =
        (!spec.maxChars || body.length <= spec.maxChars) &&
        (!spec.maxWords || words(body) <= spec.maxWords) &&
        (!spec.minWords || words(body) >= spec.minWords);
      row.banned = findBanned(text, profile.banned).length === 0;
      row.style = findContractions(text).length === 0 && !/[—;!]/.test(text);
      row.supported = !result.unresolved.some((u) => /not supported|truth check/i.test(u));
      row.rounds = result.rounds;
      row.costUsd += result.usage.costUsd;
    }
  } catch (error) {
    row.error = String(error).slice(0, 160);
  }
  row.seconds = (Date.now() - started) / 1000;
  return row;
}

const fixtures = loadFixtures();
const rows: Row[] = [];
for (let i = 0; i < fixtures.length; i += 4) {
  rows.push(...(await Promise.all(fixtures.slice(i, i + 4).map(evaluate))));
}

const mark = (m: Mark): string => (m === null ? "-" : m ? "pass" : "FAIL");
const drafted = rows.filter((r) => r.required !== null);
const rate = (pick: (r: Row) => Mark): string =>
  `${drafted.filter((r) => pick(r)).length}/${drafted.length}`;
const sum = (pick: (r: Row) => number): number => rows.reduce((total, r) => total + pick(r), 0);
const times = drafted.map((r) => r.seconds).sort((a, b) => a - b);

const report = [
  `# Evaluation run, ${new Date().toISOString().slice(0, 10)}`,
  "",
  `Models: extraction \`${extractModel}\`, drafting \`${draftModel}\`, review \`${checkModel}\`.`,
  `Fixtures: ${rows.length} fictional posts (pasted text). Drafted: ${drafted.length}.`,
  "",
  "| Measure | Result |",
  "|---|---|",
  `| Extracted fields correct | ${sum((r) => r.passedFields)}/${sum((r) => r.totalFields)} |`,
  `| Required codes and answers present | ${rate((r) => r.required)} |`,
  `| Within the channel length limit | ${rate((r) => r.length)} |`,
  `| No banned phrases | ${rate((r) => r.banned)} |`,
  `| Style rules kept | ${rate((r) => r.style)} |`,
  `| No unsupported claim left after review | ${rate((r) => r.supported)} |`,
  `| Median time, post to checked draft | ${(times[Math.floor(times.length / 2)] ?? 0).toFixed(1)} s |`,
  `| Total model cost | $${sum((r) => r.costUsd).toFixed(4)} |`,
  `| Failed calls | ${rows.filter((r) => r.error).length} |`,
  "",
  "| Fixture | Fields | Asked first | Required | Length | Banned | Style | Supported | Rewrites | Seconds |",
  "|---|---|---|---|---|---|---|---|---|---|",
  ...rows.map((r) =>
    r.error
      ? `| ${r.id} | error: ${r.error} | | | | | | | | |`
      : `| ${r.id} | ${r.passedFields}/${r.totalFields} | ${r.asks ? "yes" : "no"} | ${mark(r.required)} | ${mark(r.length)} | ${mark(r.banned)} | ${mark(r.style)} | ${mark(r.supported)} | ${r.rounds ?? "-"} | ${r.seconds.toFixed(1)} |`,
  ),
  "",
].join("\n");

const dir = join(import.meta.dirname, "reports");
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, "latest.md"), report);
console.log(report);
