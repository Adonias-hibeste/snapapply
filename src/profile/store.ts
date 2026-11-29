import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseBanned } from "./banned.js";
import { parseProfile, type Profile } from "./facts.js";
import { parseProofs, type Proof } from "./proofs.js";
import { addSample, parseStyle, setGuide, type Sample, type Style } from "./style.js";

export interface LoadedProfile {
  profile: Profile;
  proofs: Proof[];
  banned: string[];
  style: Style;
}

export class ProfileStore {
  constructor(private readonly dir: string) {}

  private async read(name: string): Promise<string> {
    try {
      return await readFile(join(this.dir, name), "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return "";
      throw error;
    }
  }

  // Read on every call so edits to the files apply without a restart.
  async load(): Promise<LoadedProfile> {
    const [me, proofs, banned, style] = await Promise.all(
      ["me.md", "proofs.md", "banned_phrases.md", "style.md"].map((name) => this.read(name)),
    );
    return {
      profile: parseProfile(me ?? ""),
      proofs: parseProofs(proofs ?? ""),
      banned: parseBanned(banned ?? ""),
      style: parseStyle(style ?? ""),
    };
  }

  async addSample(sample: Sample): Promise<number> {
    const next = addSample(await this.read("style.md"), sample);
    await writeFile(join(this.dir, "style.md"), next);
    return parseStyle(next).samples.length;
  }

  async saveGuide(guide: string): Promise<void> {
    await writeFile(join(this.dir, "style.md"), setGuide(await this.read("style.md"), guide));
  }
}
