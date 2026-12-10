// Turns the library's form fields into clean values. Pure, so it is easy to test.
import { FACT_SECTIONS, type FactSection, type ProjectLink } from "@applyvue/core/library";

export const LIMITS = {
  title: 120,
  long: 2000,
  short: 120,
  period: 60,
  listItem: 40,
  listItems: 20,
  links: 8,
  factValue: 1000,
  factLabel: 80,
} as const;

/** "Flutter, Firebase,  , Dart" → ["Flutter", "Firebase", "Dart"], without repeats. */
export function splitList(value: string): string[] {
  const seen = new Set<string>();
  const items: string[] = [];
  for (const raw of value.split(/[,\n]/)) {
    const item = raw.trim().slice(0, LIMITS.listItem);
    const k = item.toLowerCase();
    if (item && !seen.has(k)) {
      seen.add(k);
      items.push(item);
    }
  }
  return items.slice(0, LIMITS.listItems);
}

/** Tags are matched against job posts, so they are kept lower case. */
export const splitTags = (value: string): string[] =>
  splitList(value.toLowerCase()).map((t) => t.replace(/\s+/g, "-"));

/** Pairs of label and URL fields; rows without a URL are skipped. Returns an error for a bad URL. */
export function readLinks(labels: string[], urls: string[]): ProjectLink[] | string {
  const links: ProjectLink[] = [];
  for (const [i, raw] of urls.entries()) {
    const url = raw.trim();
    if (!url) continue;
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      return `"${url.slice(0, 60)}" is not a web address. Start it with https://`;
    }
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return "Links must start with https:// or http://";
    }
    const label = (labels[i] ?? "").trim().slice(0, 40) || parsed.hostname.replace(/^www\./, "");
    links.push({ label, url: parsed.toString() });
  }
  return links.slice(0, LIMITS.links);
}

export const isSection = (value: string): value is FactSection =>
  (FACT_SECTIONS as readonly string[]).includes(value);

export const clip = (value: string, max: number) => value.trim().slice(0, max);
