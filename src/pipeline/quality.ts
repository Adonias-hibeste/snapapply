export type CheckState = "passed" | "fixed" | "failed" | "not run";

export interface QualityItem {
  name: string;
  state: CheckState;
}

// Groups the failure messages from the checks into the few checks the owner sees.
const CHECKS: { name: string; pattern: RegExp }[] = [
  { name: "Truth check", pattern: /not supported by the profile|not backed by the profile/i },
  {
    name: "Required items",
    pattern: /required code|must be in the first line|is not answered|instruction not followed/i,
  },
  {
    name: "Length",
    pattern: /too long|too short|too many lines|too few lines|body is empty|subject line/i,
  },
  { name: "Banned phrases", pattern: /banned phrases/i },
  { name: "Style", pattern: /dash|placeholder|emoji|spelling or grammar|starts the same way/i },
  {
    name: "Details",
    pattern: /links? that|unknown email|greets|phone number|rate or price|numbers that/i,
  },
];

export function qualityReport(
  history: string[][],
  unresolved: string[],
  reviewed: boolean,
): QualityItem[] {
  const earlier = history.flat();
  return CHECKS.map(({ name, pattern }) => {
    if (name === "Truth check" && !reviewed) return { name, state: "not run" };
    if (unresolved.some((f) => pattern.test(f))) return { name, state: "failed" };
    if (earlier.some((f) => pattern.test(f))) return { name, state: "fixed" };
    return { name, state: "passed" };
  });
}
