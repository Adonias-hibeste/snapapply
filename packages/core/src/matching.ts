import type { JobExtraction } from "./pipeline/schema.js";

// Words that say nothing about the work, so they never pull a project up.
const STOP = new Set(
  `the and for with you your our are will have has this that from who what when must should can
  able work working experience years year strong good great plus nice bonus preferred required
  requirements looking developer engineer freelancer team role job remote full part time based
  knowledge skills skill etc using use build building help need needs want wants new well also
  any all one two three more least about into over per of or is to in on at as be an a`.split(
    /\s+/,
  ),
);

/**
 * The words of a job that matter for finding matching projects: from the role, the listed
 * requirements and what they ask for. Lower case, no repeats, at most 40.
 */
export function matchTerms(job: Pick<JobExtraction, "role" | "requirements" | "asks">): string[] {
  const text = [job.role.value ?? "", ...job.requirements, ...job.asks].join(" ").toLowerCase();
  const words = text.match(/[\p{L}\p{N}][\p{L}\p{N}+#.-]*/gu) ?? [];
  const terms = new Set<string>();
  for (const raw of words) {
    const word = raw.replace(/[.-]+$/, "");
    if (word.length < 2 || STOP.has(word) || /^\d+\+?$/.test(word)) continue;
    terms.add(word);
    if (terms.size === 40) break;
  }
  return [...terms];
}
