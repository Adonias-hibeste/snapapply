import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import type { Db } from "../db/client.js";

export const DOC_NAMES = ["me", "proofs", "banned_phrases", "style"] as const;
export type DocName = (typeof DOC_NAMES)[number];

export interface ProfileDocs {
  // An absent document reads as empty.
  read(name: DocName): Promise<string>;
  write(name: DocName, content: string): Promise<void>;
}

export class FileDocs implements ProfileDocs {
  constructor(private readonly dir: string) {}

  async read(name: DocName): Promise<string> {
    try {
      return await readFile(join(this.dir, `${name}.md`), "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return "";
      throw error;
    }
  }

  async write(name: DocName, content: string): Promise<void> {
    await writeFile(join(this.dir, `${name}.md`), content);
  }
}

export const contentHash = (content: string): string =>
  createHash("sha256").update(content).digest("hex");

export interface RemoteDoc {
  content: string;
  // Hash of what was last pushed or pulled. A different content means the bot edited it since.
  syncedHash: string;
}

export class DatabaseDocs implements ProfileDocs {
  constructor(private readonly db: Db) {}

  async remote(name: DocName): Promise<RemoteDoc | null> {
    const { data, error } = await this.db
      .from("profile_docs")
      .select("content, content_hash")
      .eq("name", name)
      .maybeSingle();
    if (error) throw new Error(`read profile failed: ${error.message}`);
    const row = z.object({ content: z.string(), content_hash: z.string() }).nullable().parse(data);
    return row ? { content: row.content, syncedHash: row.content_hash } : null;
  }

  async read(name: DocName): Promise<string> {
    return (await this.remote(name))?.content ?? "";
  }

  // Edits made by the bot leave the synced hash alone, so a later push can notice them.
  async write(name: DocName, content: string): Promise<void> {
    const existing = await this.remote(name);
    await this.save(name, content, existing?.syncedHash ?? contentHash(content));
  }

  async sync(name: DocName, content: string): Promise<void> {
    await this.save(name, content, contentHash(content));
  }

  private async save(name: DocName, content: string, syncedHash: string): Promise<void> {
    const { error } = await this.db.from("profile_docs").upsert({
      name,
      content,
      content_hash: syncedHash,
      synced_at: new Date().toISOString(),
    });
    if (error) throw new Error(`save profile failed: ${error.message}`);
  }
}
