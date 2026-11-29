import { bullets, section, stripComments } from "./markdown.js";

// "thrilled/excited" in one entry bans both wordings.
function expand(phrase: string): string[] {
  const match = /([\p{L}']+(?:\/[\p{L}']+)+)/u.exec(phrase);
  if (!match?.[1]) return [phrase];
  const [whole] = match;
  return match[1].split("/").flatMap((word) => expand(phrase.replace(whole, word)));
}

export function parseBanned(markdown: string): string[] {
  return bullets(section(stripComments(markdown), "Phrases")).flatMap(expand);
}

const normalize = (text: string): string =>
  ` ${text
    .toLowerCase()
    .replaceAll("’", "'")
    .replace(/[^\p{L}\p{N}']+/gu, " ")
    .trim()} `;

export function findBanned(text: string, phrases: string[]): string[] {
  const haystack = normalize(text);
  return phrases.filter((phrase) => haystack.includes(normalize(phrase)));
}
