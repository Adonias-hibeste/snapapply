import { bullets, isPlaceholder, slug, stripComments, UNVERIFIED_TAG } from "./markdown.js";

export interface Fact {
  id: string;
  section: string;
  text: string;
}

export interface Profile {
  facts: Fact[];
  unverified: Fact[];
  privateValues: string[];
}

const LABELLED = /^([^:]{1,80}):\s*(.*)$/;

export function parseProfile(markdown: string): Profile {
  const profile: Profile = { facts: [], unverified: [], privateValues: [] };
  const used = new Set<string>();
  let heading = "";
  let subheading = "";

  for (const line of stripComments(markdown).split("\n")) {
    if (line.startsWith("## ")) {
      heading = line.slice(3).trim();
      subheading = "";
      continue;
    }
    if (line.startsWith("### ")) {
      subheading = line.slice(4).trim();
      continue;
    }
    const bullet = bullets(line)[0];
    if (!bullet || !heading) continue;

    const unverified = bullet.includes(UNVERIFIED_TAG);
    const text = bullet.replaceAll(UNVERIFIED_TAG, "").trim();
    const labelled = LABELLED.exec(text);
    const value = labelled ? (labelled[2] ?? "").trim() : text;
    if (isPlaceholder(value)) continue;

    // Private values exist only so drafts can be checked for leaks. They are never facts.
    if (heading.toLowerCase().startsWith("private")) {
      profile.privateValues.push(value);
      continue;
    }

    const path = subheading ? `${heading} > ${subheading}` : heading;
    const base = [heading, subheading, labelled?.[1] ?? value]
      .filter(Boolean)
      .map((part) => slug(part))
      .join(".");
    let id = base;
    for (let n = 2; used.has(id); n++) id = `${base}-${n}`;
    used.add(id);

    (unverified ? profile.unverified : profile.facts).push({ id, section: path, text });
  }
  return profile;
}
