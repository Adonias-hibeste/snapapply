import { DOC_NAMES, FileDocs, type ProfileDocs } from "./docs.js";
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
  private readonly docs: ProfileDocs;

  constructor(source: string | ProfileDocs) {
    this.docs = typeof source === "string" ? new FileDocs(source) : source;
  }

  // Read on every call so edits apply without a restart.
  async load(): Promise<LoadedProfile> {
    const [me, proofs, banned, style] = await Promise.all(
      DOC_NAMES.map((name) => this.docs.read(name)),
    );
    return {
      profile: parseProfile(me ?? ""),
      proofs: parseProofs(proofs ?? ""),
      banned: parseBanned(banned ?? ""),
      style: parseStyle(style ?? ""),
    };
  }

  async addSample(sample: Sample): Promise<number> {
    const next = addSample(await this.docs.read("style"), sample);
    await this.docs.write("style", next);
    return parseStyle(next).samples.length;
  }

  async saveGuide(guide: string): Promise<void> {
    await this.docs.write("style", setGuide(await this.docs.read("style"), guide));
  }
}
