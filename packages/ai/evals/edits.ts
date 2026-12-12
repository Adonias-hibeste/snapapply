// Runs the 40 quick-edit evals and checks each result with code: no new facts, names kept,
// no dashes, emojis or avoided phrases, and the case's own checks. Also prints latency.
// Free stand-in by default (it only does simple rule edits, so many cases fail on content);
// --live calls OpenRouter with MODEL_QUICK (costs money, ask first).
//   pnpm eval:edits [--live] [--only id,id]
import { finishEval } from "../src/evals/scores.js";
import { mkdirSync, writeFileSync } from "node:fs";
import { editWarnings } from "@applyvue/core/checks/edit";
import { DEFAULT_BANNED } from "@applyvue/core/profile/defaultBanned";
import { OpenRouterProvider } from "../src/openrouter.js";
import { cleanEdit, quickEdit } from "../src/edit/quickEdit.js";
import { StandInEditor } from "../src/edit/standIn.js";
import type { StreamingProvider } from "../src/provider.js";
import { EDIT_CASES, type EditCase } from "./editCases.js";

const args = process.argv.slice(2);
const live = args.includes("--live");
const only = args.includes("--only") ? (args[args.indexOf("--only") + 1] ?? "").split(",") : null;
const model = process.env.MODEL_QUICK ?? "deepseek/deepseek-v4.1-flash";
const apiKey = process.env.OPENROUTER_API_KEY;
if (live && !apiKey) throw new Error("--live needs OPENROUTER_API_KEY in .env");
const provider: StreamingProvider = live
  ? new OpenRouterProvider({ apiKey: apiKey ?? "", timeoutMs: 30_000 })
  : new StandInEditor(0);

const words = (t: string) => t.split(/\s+/).filter(Boolean).length;
const paragraphs = (t: string) => t.split(/\n{2,}/).filter((p) => p.trim()).length;

/** Problems with one result; empty means it passed. */
export function judge(c: EditCase, after: string): string[] {
  const problems: string[] = [];
  const { warnings, missing } = editWarnings({ before: c.text, after, banned: DEFAULT_BANNED });
  // Translation may rewrite numbers as words; every other new fact is a failure.
  problems.push(
    ...warnings.filter((w) => !(c.action === "translate" && w.startsWith("Adds a number"))),
  );
  if (!after.trim()) problems.push("empty result");
  for (const k of c.keep ?? []) if (!after.includes(k)) problems.push(`lost "${k}"`);
  for (const k of c.include ?? []) {
    if (!after.toLowerCase().includes(k.toLowerCase())) problems.push(`missing "${k}"`);
  }
  for (const k of c.exclude ?? []) if (after.includes(k)) problems.push(`still has "${k}"`);
  if (c.needsAdd && missing.length === 0) problems.push("did not ask for the missing fact");
  if (!c.needsAdd && missing.length > 0) problems.push(`asked for facts: ${missing.join("; ")}`);
  if (c.action === "shorter" && words(after) > words(c.text) * 0.85) {
    problems.push(`not shorter: ${String(words(after))} of ${String(words(c.text))} words`);
  }
  if (c.action === "grammar") {
    const ratio = words(after) / Math.max(1, words(c.text));
    if (ratio < 0.8 || ratio > 1.2) problems.push("rewrote more than the grammar");
  }
  if (c.action !== "shorter" && c.action !== "ask" && paragraphs(after) !== paragraphs(c.text)) {
    problems.push("changed the number of paragraphs");
  }
  return problems;
}

const cases = EDIT_CASES.filter((c) => !only || only.includes(c.id));
const rows: {
  id: string;
  action: string;
  ok: boolean;
  problems: string[];
  firstMs: number | null;
  totalMs: number;
  output: string;
}[] = [];
let cost = 0;
for (const c of cases) {
  let text = "";
  let firstMs: number | null = null;
  let totalMs = 0;
  let problems: string[];
  try {
    for await (const e of quickEdit({ provider, model, banned: DEFAULT_BANNED }, c)) {
      if (e.type === "delta") text += e.text;
      else {
        firstMs = e.firstTokenMs;
        totalMs = e.latencyMs;
        cost += e.usage.costUsd;
      }
    }
    text = cleanEdit(text, c.text);
    problems = judge(c, text);
  } catch (error) {
    problems = [`failed: ${(error as Error).message}`];
  }
  rows.push({
    id: c.id,
    action: c.action,
    ok: problems.length === 0,
    problems,
    firstMs,
    totalMs,
    output: text,
  });
  console.log(`${problems.length ? "✗" : "✓"} ${c.id.padEnd(20)} ${problems.join("; ")}`);
}

const pct = (v: number[], p: number) =>
  [...v].sort((a, b) => a - b)[Math.min(v.length - 1, Math.floor((p / 100) * v.length))] ?? NaN;
const first = rows.flatMap((r) => (r.firstMs === null ? [] : [r.firstMs]));
const passed = rows.filter((r) => r.ok).length;
const summary = [
  `${live ? model : "stand-in"}: ${String(passed)}/${String(rows.length)} passed`,
  `first words p50 ${String(Math.round(pct(first, 50)))} ms, p90 ${String(Math.round(pct(first, 90)))} ms`,
  `whole edit p50 ${String(
    Math.round(
      pct(
        rows.map((r) => r.totalMs),
        50,
      ),
    ),
  )} ms`,
  ...(live ? [`cost $${cost.toFixed(5)}`] : []),
];
console.log(`\n${summary.join("\n")}`);

// Outputs are kept next to the report for reading; the folder is not committed.
const dir = new URL("./reports/", import.meta.url);
mkdirSync(dir, { recursive: true });
const stamp = new Date().toISOString().slice(0, 16).replace(":", "");
writeFileSync(
  new URL(`edits-${stamp}${live ? "" : "-stand-in"}.json`, dir),
  JSON.stringify({ summary, rows }, null, 2),
);

// --check (CI) compares with the stand-in floor; --record saves this run (evals/scores.json).
finishEval(
  "edits",
  { live, model, args },
  { passed: { passed, total: rows.length } },
  { firstWordsP50Ms: Math.round(pct(first, 50)) },
);
