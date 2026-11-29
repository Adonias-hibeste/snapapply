import type { JobExtraction } from "../src/pipeline/schema.js";
import type { Fixture } from "./fixtures.js";

export interface Score {
  passed: number;
  total: number;
  failures: string[];
  critical: string[];
}

const loose = (s: string): string =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

function similar(actual: string | null, expected: string | null): boolean {
  if (!actual || !expected) return !actual && !expected;
  return loose(actual).includes(loose(expected)) || loose(expected).includes(loose(actual));
}

export function scoreExtraction(job: JobExtraction, fixture: Fixture): Score {
  const e = fixture.expected;
  const score: Score = { passed: 0, total: 0, failures: [], critical: [] };
  const check = (name: string, ok: boolean, actual: unknown, critical = false) => {
    score.total++;
    if (ok) {
      score.passed++;
      return;
    }
    const message = `${name}=${JSON.stringify(actual)}`;
    score.failures.push(message);
    if (critical) score.critical.push(message);
  };

  check("input_kind", job.input_kind === e.input_kind, job.input_kind);
  if (e.input_kind === "other") return score;

  // Emails, codes and names end up in the application, so they must match exactly.
  check(
    "contact_email",
    job.contact_email.value === e.contact_email,
    job.contact_email.value,
    true,
  );
  const codes = job.codes.map((c) => c.value).sort();
  check("codes", codes.join("|") === [...e.codes].sort().join("|"), codes, true);
  const name = job.contact_name.value;
  check(
    "contact_name",
    e.contact_name === null ? name === null : (name?.includes(e.contact_name) ?? false),
    name,
    true,
  );

  if (e.input_kind !== "job_post") return score;
  check("channel", job.channel === e.channel, job.channel);
  check("company", similar(job.company.value, e.company), job.company.value, true);
  check("role", similar(job.role.value, e.role), job.role.value);
  if (e.screening_questions !== undefined) {
    const count = job.screening_questions.length;
    check("screening_questions", count === e.screening_questions, count);
  }
  return score;
}
