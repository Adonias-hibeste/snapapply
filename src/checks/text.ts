const escapeRegExp = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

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
    .filter((line) => line && !/^(hi|hello|hey|dear)\b[^.]{0,40},?$/i.test(line))
    .join(" ")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, "")
    .split(/\s+/)
    .slice(0, 5)
    .join(" ");

const ABBREVIATION = /\b(inc|ltd|llc|corp|co|etc|vs|e\.g|i\.e)\.\s*$/i;

export function capitaliseSentences(text: string): string {
  return text.replace(
    /(^|[.?]["']?\s+)([a-z])(?=[a-z]*(?![\w/:.@-]*[A-Z])(?:\s|,|$))/g,
    (match, before: string, letter: string, offset: number, whole: string) =>
      // "Inc. on a platform" continues the sentence, so it keeps its lower case.
      ABBREVIATION.test(whole.slice(0, offset + before.length))
        ? match
        : `${before}${letter.toUpperCase()}`,
  );
}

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

const PRODUCT_NAMES = [
  "CV",
  "WhatsApp",
  "GitHub",
  "LinkedIn",
  "Telegram",
  "Upwork",
  "Flutter",
  "React Native",
  "TypeScript",
  "JavaScript",
  "Node.js",
  "Next.js",
  "Supabase",
  "PostgreSQL",
  "Postgres",
  "Firebase",
  "MongoDB",
  "OpenAI",
  "iOS",
  "Android",
  "Swift",
  "Kotlin",
  "Python",
];

// The lower-case style rule is for ordinary words. Product and company names keep their capitals.
// Links and email addresses are left exactly as written.
export function restoreNames(text: string, extraNames: string[] = []): string {
  const names = [...PRODUCT_NAMES, ...extraNames].filter(Boolean);
  return text
    .split(/(\b(?:https?:\/\/|www\.)\S+|\S+@\S+)/)
    .map((part, i) =>
      i % 2 === 1
        ? part
        : names.reduce((out, name) => {
            const pattern = new RegExp(
              `(?<![\\p{L}\\p{N}])${escapeRegExp(name)}(?![\\p{L}\\p{N}])`,
              "giu",
            );
            return out.replace(pattern, name);
          }, part),
    )
    .join("");
}

const LINK_LINE = /^[\p{L} ]{2,20}:\s*https?:\/\/\S+$/u;

// Models often put links under the signature. The name belongs on the last line.
export function signatureLast(body: string): string {
  const blocks = body.split(/\n{2,}/);
  const links = blocks.at(-1);
  const signature = blocks.at(-2);
  if (!links || !signature || blocks.length < 3) return body;
  const isLinks = links.split("\n").every((line) => LINK_LINE.test(line.trim()));
  const isSignature = signature
    .split("\n")
    .every((line) => line.trim().split(/\s+/).length <= 3 && !/[.?!:,]$/.test(line.trim()));
  if (!isLinks || !isSignature) return body;
  return [...blocks.slice(0, -2), links, signature].join("\n\n");
}
