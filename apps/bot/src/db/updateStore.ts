import type { Db } from "./client.js";
import type { UpdateStore } from "../bot/middleware/dedupe.js";

export class SupabaseUpdateStore implements UpdateStore {
  constructor(private readonly db: Db) {}

  async claim(updateId: number): Promise<boolean> {
    const { data, error } = await this.db
      .from("processed_updates")
      .upsert({ update_id: updateId }, { onConflict: "update_id", ignoreDuplicates: true })
      .select("update_id");
    if (error) throw new Error(`processed_updates upsert failed: ${error.message}`);
    return data.length > 0;
  }
}
