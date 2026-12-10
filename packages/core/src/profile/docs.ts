import { createHash } from "node:crypto";

export const DOC_NAMES = ["me", "proofs", "banned_phrases", "style"] as const;
export type DocName = (typeof DOC_NAMES)[number];

export interface ProfileDocs {
  read(name: DocName): Promise<string>;
  write(name: DocName, content: string): Promise<void>;
}

export const contentHash = (content: string): string =>
  createHash("sha256").update(content).digest("hex");

export interface RemoteDoc {
  content: string;
  syncedHash: string;
}
