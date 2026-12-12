// The v1 evals: 30 made-up posts (evals/posts.json) against a made-up library (library.json).
// Measures reading the post, matching projects and the fit verdict.
//
//   pnpm eval:v1          free: the stand-in reader, so only matching is a real measurement
//   pnpm eval:v1 --live   the real model through OpenRouter: COSTS MONEY, ask the owner first
//
// Needs the local v1 stack (pnpm db:v1:start): matching runs the real match_projects() inside a
// transaction that is rolled back, so nothing is left behind.
import { finishEval } from "@applyvue/ai/evals/scores";
import { parseBudget } from "@applyvue/core/budget";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { OpenRouterProvider } from "@applyvue/ai/openrouter";
import type { AiProvider } from "@applyvue/ai/provider";
import { extractJob } from "@applyvue/ai/pipeline/extract";
import {
  buildFitText,
  computeFit,
  FIT_SYSTEM,
  fitSchema,
  type FitFact,
  type FitProject,
  type RedFlagKind,
} from "@applyvue/ai/pipeline/fit";
import { matchTerms } from "@applyvue/core/matching";
import type { JobExtraction } from "@applyvue/core/pipeline/schema";
import { standInProvider } from "../src/capture/standIn.js";
import { loosely, type Post } from "./posts.js";

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const live = process.argv.includes("--live");
const only = process.argv.includes("--only")
  ? process.argv[process.argv.indexOf("--only") + 1]
  : null;

interface Library {
  facts: { key: string; section: string; label: string; value: string }[];
  projects: (Omit<FitProject, "id"> & { key: string })[];
}
const library = JSON.parse(readFileSync(here("./library.json"), "utf8")) as Library;
const { posts: allPosts, today } = JSON.parse(readFileSync(here("./posts.json"), "utf8")) as {
  posts: Post[];
  today: string;
};
const posts = only ? allPosts.filter((p) => p.id === only) : allPosts;

const apiKey = process.env.OPENROUTER_API_KEY;
if (live && !apiKey) throw new Error("--live needs OPENROUTER_API_KEY in .env");
const provider: AiProvider = live && apiKey ? new OpenRouterProvider({ apiKey }) : standInProvider;
const model = process.env.MODEL_EXTRACT ?? "deepseek/deepseek-v4.1-flash";

// The local stack's database (never a hosted one).
const status = execFileSync(
  "pnpm",
  ["exec", "supabase", "status", "-o", "env", "--workdir", here("../../../packages/db/v1")],
  { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
);
const dbUrl = /^DB_URL="?([^"\n]+)"?$/m.exec(status)?.[1] ?? "";
if (!dbUrl.includes("127.0.0.1")) throw new Error("Start the local stack: pnpm db:v1:start");

const db = new pg.Client({ connectionString: dbUrl });
await db.connect();
await db.query("begin");
const user = await db.query<{ id: string }>(
  `insert into auth.users (id, email, aud, role)
   values (gen_random_uuid(), 'eval-' || gen_random_uuid() || '@eval.invalid', 'authenticated', 'authenticated')
   returning id`,
);
const userId = user.rows[0]?.id ?? "";
const ws = (
  await db.query<{ workspace_id: string }>(
    "select workspace_id from public.members where user_id = $1",
    [userId],
  )
).rows[0]?.workspace_id;
const keyById = new Map<string, string>();
const projects: FitProject[] = [];
for (const [i, p] of library.projects.entries()) {
  const { rows } = await db.query<{ id: string }>(
    `insert into public.portfolio_items (workspace_id, key, title, built, result, stack, tags, status, position)
     values ($1, $2, $3, $4, $5, $6, $7, 'ready', $8) returning id`,
    [ws, p.key, p.title, p.built, p.result, p.stack, p.tags, i],
  );
  const id = rows[0]?.id ?? "";
  keyById.set(id, p.key);
  projects.push({
    id,
    title: p.title,
    built: p.built,
    result: p.result,
    stack: p.stack,
    tags: p.tags,
  });
}
const facts: FitFact[] = library.facts.map((f) => ({
  id: f.key,
  section: f.section,
  label: f.label,
  value: f.value,
}));
// From here on, queries run as the user, so row-level security applies as in the app.
await db.query("set local role authenticated");
await db.query("select set_config('request.jwt.claims', $1, true)", [
  JSON.stringify({ sub: userId, role: "authenticated", aal: "aal1" }),
]);

async function match(job: Pick<JobExtraction, "role" | "requirements" | "asks">, n: number) {
  const { rows } = await db.query<{ project_id: string }>(
    "select project_id from public.match_projects($1, $2, $3)",
    [ws, matchTerms(job), n],
  );
  return rows.map((r) => r.project_id);
}

interface Row {
  id: string;
  fields: { passed: number; total: number; failures: string[] };
  top1: boolean | null;
  top3: boolean | null;
  matched: string;
  verdict: string | null;
  verdictOk: boolean | null;
  score: number | null;
  flagsFound: number;
  flagsExpected: number;
  extraFlags: string[];
  costUsd: number;
  seconds: number;
}
const rows: Row[] = [];
// What the model answered, saved next to the report (not committed) to explain misses later.
const raw: unknown[] = [];

try {
  for (const post of posts) {
    const e = post.expected;
    const row: Row = {
      id: post.id,
      fields: { passed: 0, total: 0, failures: [] },
      top1: null,
      top3: null,
      matched: "",
      verdict: null,
      verdictOk: null,
      score: null,
      flagsFound: 0,
      flagsExpected: e.red_flags.length,
      extraFlags: [],
      costUsd: 0,
      seconds: 0,
    };
    const started = performance.now();

    // 1. Matching on the post's true requirements, so a misread post does not count against it.
    if (e.best) {
      const value = (v: string | null) => ({ value: v, confidence: 1 });
      const found = (
        await match({ role: value(e.role), requirements: e.requirements, asks: e.asks }, 3)
      ).map((id) => keyById.get(id) ?? id);
      row.matched = found[0] ?? "none";
      row.top1 = e.best.includes(found[0] ?? "");
      row.top3 = found.some((k) => e.best?.includes(k));
    }

    // 2. Reading the post.
    const read = await extractJob(provider, model, { text: post.text });
    row.costUsd += read.usage.costUsd;
    const job = read.data;
    const check = (name: string, ok: boolean, actual: unknown) => {
      row.fields.total++;
      if (ok) row.fields.passed++;
      else row.fields.failures.push(`${name}=${JSON.stringify(actual)}`);
    };
    check("kind", job.input_kind === e.input_kind, job.input_kind);
    if (e.input_kind !== "other") {
      check("email", job.contact_email.value === e.contact_email, job.contact_email.value);
      check("company", loosely(job.company.value, e.company), job.company.value);
    }
    if (e.input_kind === "job_post") {
      if (e.channel) check("channel", job.channel === e.channel, job.channel);
      check("role", loosely(job.role.value, e.role), job.role.value);
      if (e.deadline) check("deadline", job.deadline.value === e.deadline, job.deadline.value);
      if (e.budget !== undefined) {
        const read = parseBudget(job.budget_text);
        check("budget", JSON.stringify(read) === JSON.stringify(e.budget), job.budget_text);
      }
    }

    // 3. Fit, as the worker does it: the 8 best-matching projects, then the model's judgement.
    if (e.verdict) {
      const ids = new Set(await match(job, 8));
      const input = {
        job,
        facts,
        projects: projects.filter((p) => ids.has(p.id)),
        today,
        postText: post.text,
      };
      const { text, ids: idMap } = buildFitText(input);
      const res = await provider.generateStructured({
        model,
        system: FIT_SYSTEM,
        text,
        schemaName: "job_fit",
        schema: fitSchema,
        maxTokens: 3000,
      });
      row.costUsd += res.usage.costUsd;
      const fit = computeFit(res.data, input, idMap);
      raw.push({ id: post.id, read: job, fit: res.data, library: [...idMap.entries()] });
      row.verdict = fit.verdict;
      row.score = fit.score;
      row.verdictOk = e.verdict.includes(fit.verdict);
      const kinds = new Set<RedFlagKind>(res.data.red_flags.map((f) => f.kind));
      row.flagsFound = e.red_flags.filter((k) => kinds.has(k)).length;
      row.extraFlags = [...kinds].filter((k) => !e.red_flags.includes(k));
    }
    row.seconds = (performance.now() - started) / 1000;
    rows.push(row);
    process.stdout.write(".");
  }
} finally {
  await db.query("rollback");
  await db.end();
}

// Report ---------------------------------------------------------------------------------------
const sum = (f: (r: Row) => number) => rows.reduce((n, r) => n + f(r), 0);
const count = (f: (r: Row) => boolean | null) => rows.filter((r) => f(r) === true).length;
const of = (f: (r: Row) => boolean | null) => rows.filter((r) => f(r) !== null).length;
const pct = (a: number, b: number) =>
  b ? `${String(a)}/${String(b)} (${String(Math.round((a / b) * 100))}%)` : "n/a";
const reader = live ? model : "stand-in (free, rule based)";
const median =
  [...rows.map((r) => r.seconds)].sort((a, b) => a - b)[Math.floor(rows.length / 2)] ?? 0;

const lines = [
  `# v1 evals, ${new Date().toISOString().slice(0, 10)}`,
  "",
  `Reader and judge: ${reader}. ${String(rows.length)} posts.`,
  live
    ? ""
    : "The stand-in is a set of rules, not a model: reading and fit numbers only show the harness works. Matching is real.",
  "",
  "| Measure | Result |",
  "| --- | --- |",
  `| Best project ranked first (true requirements) | ${pct(
    count((r) => r.top1),
    of((r) => r.top1),
  )} |`,
  `| Best project in the top 3 | ${pct(
    count((r) => r.top3),
    of((r) => r.top3),
  )} |`,
  `| Fields read correctly | ${pct(
    sum((r) => r.fields.passed),
    sum((r) => r.fields.total),
  )} |`,
  `| Verdict as expected | ${pct(
    count((r) => r.verdictOk),
    of((r) => r.verdictOk),
  )} |`,
  `| Red flags caught | ${pct(
    sum((r) => r.flagsFound),
    sum((r) => r.flagsExpected),
  )} |`,
  `| Posts with an unexpected red flag | ${String(rows.filter((r) => r.extraFlags.length).length)} |`,
  `| Median time per post | ${median.toFixed(1)} s |`,
  `| Model cost | $${sum((r) => r.costUsd).toFixed(4)} |`,
  "",
  "## Misses",
  "",
  ...rows.flatMap((r) => {
    const out: string[] = [];
    if (r.top1 === false) out.push(`- ${r.id}: matched ${r.matched} first`);
    if (r.fields.failures.length) out.push(`- ${r.id}: read ${r.fields.failures.join(", ")}`);
    if (r.verdictOk === false)
      out.push(`- ${r.id}: verdict ${String(r.verdict)} (${String(r.score)})`);
    if (r.flagsFound < r.flagsExpected) out.push(`- ${r.id}: missed a red flag`);
    if (r.extraFlags.length) out.push(`- ${r.id}: also flagged ${r.extraFlags.join(", ")}`);
    return out;
  }),
];
const report = lines.join("\n") + "\n";
mkdirSync(here("./reports"), { recursive: true });
const file = here(
  `./reports/${new Date().toISOString().slice(0, 10)}-${live ? model.replace(/\W+/g, "-") : "stand-in"}.md`,
);
writeFileSync(file, report);
writeFileSync(file.replace(/\.md$/, ".json"), JSON.stringify(raw, null, 2));
console.log(`\n\n${report}\nSaved to ${file}`);

// --check (CI) compares with the stand-in floor; --record saves this run (evals/scores.json).
finishEval(
  "v1",
  { live, model, args: process.argv.slice(2) },
  {
    top1: { passed: count((r) => r.top1), total: of((r) => r.top1) },
    top3: { passed: count((r) => r.top3), total: of((r) => r.top3) },
    fields: { passed: sum((r) => r.fields.passed), total: sum((r) => r.fields.total) },
    verdicts: { passed: count((r) => r.verdictOk), total: of((r) => r.verdictOk) },
    redFlags: { passed: sum((r) => r.flagsFound), total: sum((r) => r.flagsExpected) },
  },
);
