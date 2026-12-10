import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { OpenRouterProvider } from "@applyvue/ai/openrouter";
import { extractJob, type ExtractInput } from "@applyvue/ai/pipeline/extract";
import { loadFixtures, type Fixture } from "./fixtures.js";
import { scoreExtraction } from "./score.js";
import { renderScreenshot } from "./screenshot.js";

const { values } = parseArgs({
  args: process.argv.slice(2).filter((a) => a !== "--"),
  options: {
    models: {
      type: "string",
      default: process.env.MODEL_EXTRACT || "deepseek/deepseek-v4.1-flash",
    },
    modes: { type: "string", default: "text,image" },
    repeat: { type: "string", default: "1" },
    thinking: { type: "boolean", default: false },
  },
});

const apiKey = process.env.OPENROUTER_API_KEY;
if (!apiKey) throw new Error("OPENROUTER_API_KEY is not set");
const provider = new OpenRouterProvider({ apiKey });
const fixtures = loadFixtures();
const modes = values.modes.split(",");
const repeat = Number(values.repeat);

interface Row {
  model: string;
  mode: string;
  fixture: string;
  passed: number;
  total: number;
  failures: string[];
  critical: string[];
  costUsd: number;
  latencyMs: number;
  error?: string;
}

async function run(model: string, mode: string, fixture: Fixture): Promise<Row> {
  const input: ExtractInput = {
    ...(mode === "image"
      ? { images: [{ mediaType: "image/png" as const, data: renderScreenshot(fixture.text) }] }
      : { text: fixture.text }),
    ...(fixture.note ? { note: fixture.note } : {}),
    thinking: values.thinking,
  };
  const base = { model, mode, fixture: fixture.id };
  try {
    const result = await extractJob(provider, model, input);
    return {
      ...base,
      ...scoreExtraction(result.data, fixture),
      costUsd: result.usage.costUsd,
      latencyMs: result.latencyMs,
    };
  } catch (error) {
    return {
      ...base,
      passed: 0,
      total: 0,
      failures: [],
      critical: [],
      costUsd: 0,
      latencyMs: 0,
      error: String(error).slice(0, 200),
    };
  }
}

async function pool<T>(tasks: (() => Promise<T>)[], size: number): Promise<T[]> {
  const results: T[] = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: size }, async () => {
      while (next < tasks.length) {
        const index = next++;
        const task = tasks[index];
        if (task) results[index] = await task();
      }
    }),
  );
  return results;
}

const rows: Row[] = [];
for (const model of values.models.split(",")) {
  const tasks = Array.from({ length: repeat }).flatMap(() =>
    modes.flatMap((mode) => fixtures.map((fixture) => () => run(model, mode, fixture))),
  );
  const modelRows = await pool(tasks, 6);
  rows.push(...modelRows);

  const ok = modelRows.filter((r) => !r.error);
  const sum = (f: (r: Row) => number) => ok.reduce((a, r) => a + f(r), 0);
  const latencies = ok.map((r) => r.latencyMs).sort((a, b) => a - b);
  const line = [
    model.padEnd(36),
    `fields ${(
      (100 * sum((r) => r.passed)) /
      Math.max(
        1,
        sum((r) => r.total),
      )
    ).toFixed(1)}%`,
    `critical errors ${sum((r) => r.critical.length)}`,
    `failed calls ${modelRows.length - ok.length}/${modelRows.length}`,
    `median ${((latencies[Math.floor(latencies.length / 2)] ?? 0) / 1000).toFixed(1)}s`,
    `p90 ${((latencies[Math.floor(latencies.length * 0.9)] ?? 0) / 1000).toFixed(1)}s`,
    `$${(sum((r) => r.costUsd) / Math.max(1, ok.length)).toFixed(5)}/job`,
  ].join("  ");
  console.log(line);
  for (const r of modelRows) {
    if (r.error) console.log(`    ${r.mode} ${r.fixture}: ${r.error}`);
    else if (r.failures.length) console.log(`    ${r.mode} ${r.fixture}: ${r.failures.join(", ")}`);
  }
}

const dir = join(import.meta.dirname, "reports");
mkdirSync(dir, { recursive: true });
const file = join(dir, `extract-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
writeFileSync(file, JSON.stringify(rows, null, 2));
console.log(
  `\nTotal spend: $${rows.reduce((a, r) => a + r.costUsd, 0).toFixed(4)}\nReport: ${file}`,
);
