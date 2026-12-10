import { z } from "zod";
import {
  contentHash,
  type DocName,
  type ProfileDocs,
  type RemoteDoc,
} from "@applyvue/core/profile/docs";
import type { Db } from "./client.js";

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
