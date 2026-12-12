/**
 * Tracked eval scores (M7 step 3, D86), in evals/scores.json at the repository root.
 *
 * Every eval script ends with `finishEval(suite, live, metrics, extra)`:
 *   --check   compare with the stand-in floor and exit 1 if any measure dropped (CI, free runs)
 *   --record  write this run's numbers as the new stand-in floor or the latest live score
 * Live runs cost money and only happen when the owner asks; their numbers are kept for the record.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";

export interface Measure {
  passed: number;
  total: number;
}
export type Metrics = Record<string, Measure>;

interface Entry {
  metrics: Metrics;
  date: string;
  model?: string;
  extra?: Record<string, number | string>;
}
type Scores = Record<string, { standIn?: Entry; live?: Entry }>;

// src/evals/scores.ts and dist/evals/scores.js are both three levels below packages/ai.
const FILE = new URL("../../../../evals/scores.json", import.meta.url);

const read = (): Scores =>
  existsSync(FILE) ? (JSON.parse(readFileSync(FILE, "utf8")) as Scores) : {};

/** Measures that went below the floor, as readable lines. Empty when none did. */
export function regressions(floor: Metrics, now: Metrics): string[] {
  return Object.entries(floor).flatMap(([name, f]) => {
    const n = now[name];
    if (!n) return [`${name}: missing from this run`];
    if (n.total !== f.total)
      return [
        `${name}: ${String(n.total)} cases, the floor has ${String(f.total)} (record a new floor)`,
      ];
    return n.passed < f.passed
      ? [`${name}: ${String(n.passed)}/${String(n.total)}, floor ${String(f.passed)}`]
      : [];
  });
}

export function finishEval(
  suite: string,
  opts: { live: boolean; model?: string; args: string[] },
  metrics: Metrics,
  extra: Record<string, number | string> = {},
): void {
  const scores = read();
  const mode = opts.live ? "live" : "standIn";
  if (opts.args.includes("--check")) {
    if (opts.live) throw new Error("--check is for free stand-in runs");
    const floor = scores[suite]?.standIn?.metrics;
    if (!floor) throw new Error(`no stand-in floor for ${suite}: run once with --record`);
    const bad = regressions(floor, metrics);
    if (bad.length) {
      console.error(`\n${suite}: below the recorded floor\n${bad.map((b) => `  ${b}`).join("\n")}`);
      process.exitCode = 1;
    } else console.log(`\n${suite}: at or above the recorded floor`);
  }
  if (opts.args.includes("--record")) {
    scores[suite] = {
      ...scores[suite],
      [mode]: {
        metrics,
        date: new Date().toISOString().slice(0, 10),
        // A stand-in run has no model, and its timings measure nothing.
        ...(opts.live && opts.model ? { model: opts.model } : {}),
        ...(opts.live && Object.keys(extra).length ? { extra } : {}),
      },
    };
    writeFileSync(FILE, `${JSON.stringify(scores, null, 2)}\n`);
    console.log(`Recorded ${suite} ${mode} scores in evals/scores.json`);
  }
}
