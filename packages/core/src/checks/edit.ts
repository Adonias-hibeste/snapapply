// Checks on an AI edit of the user's own text. The edit may reword, never add facts: anything
// new that could be a claim (a number, amount, email or link) is flagged for the user to confirm.
import { findBanned } from "../profile/banned.js";
import { findAmounts, findEmails, findLinks, findNumbers, normalizeLink } from "./text.js";

export interface EditCheckInput {
  before: string;
  after: string;
  banned: string[];
}

export interface EditWarnings {
  /** Things the user must look at before accepting. */
  warnings: string[];
  /** `[ADD: …]` marks: facts the edit needs from the user. They block sending. */
  missing: string[];
}

const added = (before: string[], after: string[]) => {
  const had = new Set(before);
  return [...new Set(after.filter((x) => !had.has(x)))];
};

// Numbers written as words count as the same number ("first week" to "Week 1").
const NUMBER_WORDS: Record<string, string> = {
  one: "1",
  first: "1",
  once: "1",
  two: "2",
  second: "2",
  twice: "2",
  three: "3",
  third: "3",
  four: "4",
  fourth: "4",
  five: "5",
  fifth: "5",
  six: "6",
  sixth: "6",
  seven: "7",
  seventh: "7",
  eight: "8",
  eighth: "8",
  nine: "9",
  ninth: "9",
  ten: "10",
  tenth: "10",
  eleven: "11",
  twelve: "12",
};
const writtenNumbers = (text: string): string[] =>
  (text.toLowerCase().match(/[a-z]+/g) ?? []).flatMap((w) => {
    const n = NUMBER_WORDS[w];
    return n ? [n] : [];
  });

export const ADD_MARK = /\[ADD:\s*([^\]]+)\]/g;

export function editWarnings({ before, after, banned }: EditCheckInput): EditWarnings {
  const warnings: string[] = [];
  const missing = [...after.matchAll(ADD_MARK)].map((m) => (m[1] ?? "").trim());
  const prose = after.replace(ADD_MARK, "");

  const amounts = added(findAmounts(before), findAmounts(prose));
  if (amounts.length) warnings.push(`Adds an amount: ${amounts.join(", ")}. Check it is right.`);
  const numbers = added(
    [...findNumbers(before), ...writtenNumbers(before)],
    findNumbers(prose),
  ).filter((n) => !amounts.some((a) => a.includes(n)));
  if (numbers.length) warnings.push(`Adds a number: ${numbers.join(", ")}. Check it is true.`);
  const emails = added(findEmails(before), findEmails(prose));
  if (emails.length) warnings.push(`Adds an email: ${emails.join(", ")}.`);
  // Compared without "https://" or "www.", shown as written.
  const hadLinks = new Set(findLinks(before).map(normalizeLink));
  const links = [...new Set(findLinks(prose).filter((l) => !hadLinks.has(normalizeLink(l))))];
  if (links.length) warnings.push(`Adds a link: ${links.join(", ")}.`);

  const phrases = added(findBanned(before, banned), findBanned(prose, banned));
  if (phrases.length) warnings.push(`Uses phrases you avoid: ${phrases.join(", ")}.`);
  if (/—|\s--\s/.test(prose) && !/—|\s--\s/.test(before)) {
    warnings.push("Uses a dash as punctuation.");
  }
  if (/\p{Extended_Pictographic}/u.test(prose) && !/\p{Extended_Pictographic}/u.test(before)) {
    warnings.push("Adds an emoji.");
  }
  return { warnings, missing };
}
