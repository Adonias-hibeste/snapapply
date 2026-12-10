import { DOC_NAMES, type ProfileDocs } from "./docs.js";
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

/**
 * Facts and proof from the proof library, or null to use the markdown files (no library linked,
 * or nothing in it yet).
 */
export type LibraryLoader = () => Promise<{ profile: Profile; proofs: Proof[] } | null>;

export class ProfileStore {
  constructor(
    private readonly docs: ProfileDocs,
    private readonly library?: LibraryLoader,
    private readonly onLibraryError?: (error: unknown) => void,
  ) {}

  async load(): Promise<LoadedProfile> {
    const [me, proofs, banned, style] = await Promise.all(
      DOC_NAMES.map((name) => this.docs.read(name)),
    );
    const fromFiles = {
      profile: parseProfile(me ?? ""),
      proofs: parseProofs(proofs ?? ""),
      banned: parseBanned(banned ?? ""),
      style: parseStyle(style ?? ""),
    };
    if (!this.library) return fromFiles;
    try {
      const library = await this.library();
      // Style and banned phrases still live in the files.
      return library ? { ...fromFiles, ...library } : fromFiles;
    } catch (error) {
      // Drafting keeps working from the files if the library cannot be read.
      this.onLibraryError?.(error);
      return fromFiles;
    }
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
