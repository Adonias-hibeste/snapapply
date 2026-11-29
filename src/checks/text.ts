const escapeRegExp = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Names, codes and links copied from the post or profile must not trip the style checks.
export function withoutProtected(text: string, protectedStrings: string[]): string {
  return [...protectedStrings]
    .filter(Boolean)
    .sort((a, b) => b.length - a.length)
    .reduce((out, value) => out.replace(new RegExp(escapeRegExp(value), "g"), " "), text);
}

const SHORT_FORMS =
  /\b(dont|doesnt|didnt|isnt|arent|wasnt|werent|havent|hasnt|hadnt|wouldnt|couldnt|shouldnt|cannt|ive|im|youre|youve|theyre|theyve|gonna|wanna|gotta)\b/gi;

export function findContractions(text: string): string[] {
  const apostrophes = text.match(/[\p{L}\p{N}]*['’‘ʼ][\p{L}]*/gu) ?? [];
  const short = text.match(SHORT_FORMS) ?? [];
  return [...new Set([...apostrophes, ...short])];
}

export const words = (text: string): number => text.split(/\s+/).filter(Boolean).length;

export const nonEmptyLines = (text: string): number =>
  text.split("\n").filter((line) => line.trim()).length;

export const opening = (body: string): string =>
  body
    .split("\n")
    .map((line) => line.trim())
    // The greeting line is allowed to repeat; the first real sentence is not.
    .filter((line) => line && !/^(hi|hello|hey|dear)\b[^.]{0,40},?$/i.test(line))
    .join(" ")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, "")
    .split(/\s+/)
    .slice(0, 5)
    .join(" ");

// Skips words like "iOS" that carry their own capitals.
export function capitaliseSentences(text: string): string {
  return text.replace(
    /(^|[.?]["']?\s+)([a-z])(?=[a-z]*(?![\w/:.@-]*[A-Z])(?:\s|,|$))/g,
    (_match, before: string, letter: string) => `${before}${letter.toUpperCase()}`,
  );
}

// "I" is lowercased in the middle of a sentence, as the owner writes it.
export function lowerMidSentenceI(text: string): string {
  return text.replace(/(?<=[\p{L}\p{N},][ \t])I(?=[ \t]|$)/gmu, "i");
}

const URL_PATTERN =
  /\b(?:https?:\/\/|www\.)[^\s<>()]+|\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|app|io|dev|net|org|ai|me|co)(?:\/[^\s<>()]*)?/gi;

export function findLinks(text: string): string[] {
  const withoutEmails = text.replace(/[^\s@]+@[^\s@]+/g, " ");
  return (withoutEmails.match(URL_PATTERN) ?? []).map((url) => url.replace(/[.,!?:]+$/, ""));
}

export const normalizeLink = (url: string): string =>
  url
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .replace(/\/+$/, "");

export const findEmails = (text: string): string[] =>
  (text.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g) ?? []).map((e) =>
    e.replace(/\.$/, ""),
  );

export const findPhoneNumbers = (text: string): string[] =>
  (text.match(/\+?\d[\d ().-]{7,}\d/g) ?? []).filter((m) => m.replace(/\D/g, "").length >= 9);

const MONEY =
  /(?:[$€£]|\b(?:usd|etb|eur|gbp|birr)\b)\s?\d[\d,.]*k?|\d[\d,.]*k?\s?(?:[$€£]|\b(?:usd|etb|eur|gbp|birr|dollars?)\b|(?:\/|\bper |\ban? )(?:hour|hr|day|week|month|year)\b)/gi;

export const findAmounts = (text: string): string[] => text.match(MONEY) ?? [];

export const findNumbers = (text: string): string[] =>
  (text.match(/\d+(?:[.,]\d+)*/g) ?? []).map((n) => n.replaceAll(",", ""));
