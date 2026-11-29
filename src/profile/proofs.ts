import { bullets, isPlaceholder, stripComments, UNVERIFIED_TAG } from "./markdown.js";

export interface Proof {
  id: string;
  project: string;
  tags: string[];
  built: string;
  problem?: string;
  result?: string;
  link?: string;
}

export function parseProofs(markdown: string): Proof[] {
  return stripComments(markdown)
    .split(/^## /m)
    .slice(1)
    .flatMap((block) => {
      const [id = "", ...lines] = block.split("\n");
      const fields = new Map<string, string>();
      for (const bullet of bullets(lines.join("\n"))) {
        const match = /^([^:]+):\s*(.*)$/.exec(bullet);
        const value = match?.[2]?.trim() ?? "";
        // An unconfirmed or empty field is dropped, never guessed.
        if (match?.[1] && !value.includes(UNVERIFIED_TAG) && !isPlaceholder(value)) {
          fields.set(match[1].trim().toLowerCase(), value);
        }
      }
      const built = fields.get("what i built");
      if (!built) return [];
      const proof: Proof = {
        id: id.trim(),
        project: fields.get("project") ?? id.trim(),
        tags: (fields.get("tags") ?? "")
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean),
        built,
      };
      for (const key of ["problem", "result", "link"] as const) {
        const value = fields.get(key);
        if (value) proof[key] = value;
      }
      return [proof];
    });
}
