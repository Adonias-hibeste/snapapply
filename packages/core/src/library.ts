// The proof library: facts about the person and the projects that back them up. Drafts read only
// "ready" rows that are not private. This module converts between the library rows, the old
// profile markdown (for the one-time import) and the shapes the drafter already uses.
import type { Fact, Profile } from "./profile/facts.js";
import { bullets, isPlaceholder, slug, stripComments, UNVERIFIED_TAG } from "./profile/markdown.js";
import { parseProofs, type Proof } from "./profile/proofs.js";

export const FACT_SECTIONS = [
  "identity",
  "skills",
  "experience",
  "education",
  "links",
  "rates",
  "other",
] as const;
export type FactSection = (typeof FACT_SECTIONS)[number];

export const SECTION_TITLES: Record<FactSection, string> = {
  identity: "Identity",
  skills: "Skills",
  experience: "Experience",
  education: "Education",
  links: "Links",
  rates: "Rates and availability",
  other: "Other",
};

export type ProofStatus = "draft" | "ready";

export interface LibraryFact {
  key: string;
  section: FactSection;
  grouping: string;
  label: string;
  value: string;
  status: ProofStatus;
  isPrivate: boolean;
  position: number;
}

export interface ProjectLink {
  label: string;
  url: string;
}

export interface LibraryProject {
  key: string;
  title: string;
  status: ProofStatus;
  built: string;
  problem: string;
  result: string;
  role: string;
  client: string;
  period: string;
  stack: string[];
  tags: string[];
  links: ProjectLink[];
}

const LABELLED = /^([^:]{1,80}):\s*(.*)$/;

function sectionFor(heading: string): { section: FactSection; isPrivate: boolean } {
  const h = heading.toLowerCase();
  if (h.startsWith("private")) return { section: "identity", isPrivate: true };
  if (h.startsWith("rates")) return { section: "rates", isPrivate: false };
  const known = FACT_SECTIONS.find((s) => h.startsWith(s));
  return { section: known ?? "other", isPrivate: false };
}

/**
 * Facts from the old `me.md`. Keys are built exactly as `parseProfile` builds fact ids, so
 * drafts cite the same ids before and after the import.
 */
export function factsFromMarkdown(markdown: string): LibraryFact[] {
  const facts: LibraryFact[] = [];
  const used = new Set<string>();
  const usedPrivate = new Set<string>();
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
    const label = labelled?.[1]?.trim() ?? "";
    const value = labelled ? (labelled[2] ?? "").trim() : text;
    if (isPlaceholder(value)) continue;

    const { section, isPrivate } = sectionFor(heading);
    const base = isPrivate
      ? `private.${slug(label || value)}`
      : [heading, subheading, label || value]
          .filter(Boolean)
          .map((part) => slug(part))
          .join(".");
    const taken = isPrivate ? usedPrivate : used;
    let key = base;
    for (let n = 2; taken.has(key); n++) key = `${base}-${String(n)}`;
    taken.add(key);

    facts.push({
      key,
      section,
      grouping: subheading,
      label,
      value,
      status: unverified ? "draft" : "ready",
      isPrivate,
      position: facts.length,
    });
  }
  return facts;
}

/** Projects from the old `proofs.md`. Every proof there says what was built, so it is ready. */
export function projectsFromProofs(markdown: string): LibraryProject[] {
  return parseProofs(markdown).map((proof) => ({
    key: proof.id,
    title: proof.project,
    status: "ready",
    built: proof.built,
    problem: proof.problem ?? "",
    result: proof.result ?? "",
    role: "",
    client: "",
    period: "",
    stack: [],
    tags: proof.tags,
    links:
      proof.link && /^https?:\/\//.test(proof.link) ? [{ label: "Link", url: proof.link }] : [],
  }));
}

/** The drafter's view of the library: ready facts and projects only, private values to block. */
export function libraryToProfile(
  facts: LibraryFact[],
  projects: LibraryProject[],
): { profile: Profile; proofs: Proof[] } {
  const toFact = (f: LibraryFact): Fact => {
    const heading = SECTION_TITLES[f.section];
    return {
      id: f.key,
      section: f.grouping ? `${heading} > ${f.grouping}` : heading,
      text: f.label ? `${f.label}: ${f.value}` : f.value,
    };
  };
  const ordered = [...facts].sort((a, b) => a.position - b.position);
  const profile: Profile = {
    facts: ordered.filter((f) => f.status === "ready" && !f.isPrivate).map(toFact),
    unverified: ordered.filter((f) => f.status === "draft" && !f.isPrivate).map(toFact),
    privateValues: ordered.filter((f) => f.isPrivate).map((f) => f.value),
  };
  const proofs = projects
    .filter((p) => p.status === "ready" && p.built)
    .map((p): Proof => {
      const proof: Proof = { id: p.key, project: p.title, tags: p.tags, built: p.built };
      if (p.problem) proof.problem = p.problem;
      if (p.result) proof.result = p.result;
      const link = p.links[0]?.url;
      if (link) proof.link = link;
      return proof;
    });
  return { profile, proofs };
}

export type ProjectGap = "built" | "problem" | "result" | "links" | "tags";

export const GAP_LABELS: Record<ProjectGap, string> = {
  built: "what you built",
  problem: "the problem",
  result: "the result",
  links: "a link",
  tags: "tags",
};

/** What a project still lacks. Drafts are stronger with each of these filled in. */
export function projectGaps(p: Pick<LibraryProject, ProjectGap>): ProjectGap[] {
  const gaps: ProjectGap[] = [];
  if (!p.built.trim()) gaps.push("built");
  if (!p.problem.trim()) gaps.push("problem");
  if (!p.result.trim()) gaps.push("result");
  if (p.links.length === 0) gaps.push("links");
  if (p.tags.length === 0) gaps.push("tags");
  return gaps;
}

/** A key for a new fact or project, unique among `taken`. */
export function newKey(parts: string[], taken: Iterable<string>): string {
  const used = new Set(taken);
  const base =
    parts
      .map((p) => slug(p))
      .filter(Boolean)
      .join(".") || "item";
  let key = base;
  for (let n = 2; used.has(key); n++) key = `${base}-${String(n)}`;
  return key;
}
