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
 * What the account holds, or null to use the markdown files (no account linked). Facts and proof
 * replace the files when the library has any; the style replaces the files' style once a voice
 * profile is built; phrases to avoid are added to the banned list.
 */
export type LibraryLoader = () => Promise<{
  profile: Profile;
  proofs: Proof[];
  hasProof: boolean;
  style: Style | null;
  avoid: string[];
} | null>;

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
      if (!library) return fromFiles;
      return {
        profile: library.hasProof ? library.profile : fromFiles.profile,
        proofs: library.hasProof ? library.proofs : fromFiles.proofs,
        // The global banned list stays; the user's own phrases to avoid are added to it.
        banned: [...new Set([...fromFiles.banned, ...library.avoid])],
        style: library.style ?? fromFiles.style,
      };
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
