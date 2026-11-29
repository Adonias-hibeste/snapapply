import type { LoadedProfile } from "../profile/store.js";
import type { DraftKind } from "./channelSpecs.js";
import type { Channel, JobExtraction } from "./schema.js";

function link(loaded: LoadedProfile, label: string): string | null {
  const fact = loaded.profile.facts.find((f) =>
    f.text.toLowerCase().startsWith(`${label.toLowerCase()}:`),
  );
  return fact ? fact.text.slice(fact.text.indexOf(":") + 1).trim() : null;
}

const KNOWN: { pattern: RegExp; label: string; missing: string }[] = [
  { pattern: /github/i, label: "GitHub", missing: "GitHub link is not in your profile" },
  { pattern: /portfolio/i, label: "Portfolio", missing: "Portfolio link is not in your profile" },
  { pattern: /linkedin/i, label: "LinkedIn", missing: "LinkedIn link is not in your profile" },
  {
    pattern: /\bdemo\b/i,
    label: "LeadDesk demo",
    missing: "They ask for a demo. You have no demo link yet, so do not promise one",
  },
];

export function buildChecklist(
  job: JobExtraction,
  channel: Channel,
  kind: DraftKind,
  loaded: LoadedProfile,
): string[] {
  if (kind !== "application") return [];
  const items: string[] = [];
  if (job.contact_phone.value) {
    const who = job.contact_name.value ?? "them";
    items.push(`Contact ${who}: ${job.contact_phone.value}`);
  }
  const cv = link(loaded, "CV file name (uploaded to private storage)");
  if (channel === "email") {
    items.push(`Send to ${job.contact_email.value ?? "an address you still need to find"}`);
    items.push(`Attach your CV${cv ? ` (${cv})` : ""}`);
  }
  for (const ask of job.asks) {
    if (/\b(cv|resume|résumé)\b/i.test(ask)) {
      if (channel !== "email") items.push(`Attach your CV${cv ? ` (${cv})` : ""}`);
      continue;
    }
    if (
      /connection request|short note|(message|whats ?app|dm|call|contact|write to) (me|us)/i.test(
        ask,
      )
    ) {
      continue;
    }
    const known = KNOWN.filter((k) => k.pattern.test(ask));
    for (const k of known) {
      const url = link(loaded, k.label);
      items.push(url ? `${k.label}: ${url}` : k.missing);
    }
    if (known.length === 0) items.push(`They also ask for: ${ask}`);
  }
  for (const code of job.codes) items.push(`Code ${code.value}: ${code.instruction}`);
  if (job.deadline.value) items.push(`Deadline: ${job.deadline.value}`);
  return [...new Set(items)];
}
