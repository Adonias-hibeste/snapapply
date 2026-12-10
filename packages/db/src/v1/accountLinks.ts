import { linkTokenHash, type AccountLinks } from "@applyvue/core/accounts";
import type { V1Db } from "./client.js";

export class SupabaseAccountLinks implements AccountLinks {
  constructor(private readonly db: V1Db) {}

  async redeem(token: string, chatId: number, telegramUserId: number): Promise<string | null> {
    const { data, error } = await this.db.rpc("redeem_telegram_link_token", {
      token_hash: `\\x${linkTokenHash(token)}`,
      chat_id: chatId,
      telegram_user_id: telegramUserId,
    });
    if (error) throw new Error(`redeem_telegram_link_token failed: ${error.code}`);
    // The function returns null for an invalid token; the generated type does not say so.
    const workspace: string | null = data;
    return workspace;
  }

  async isLinked(chatId: number): Promise<boolean> {
    const { count, error } = await this.db
      .from("telegram_links")
      .select("chat_id", { count: "exact", head: true })
      .eq("chat_id", chatId);
    if (error) throw new Error(`telegram_links lookup failed: ${error.code}`);
    return (count ?? 0) > 0;
  }
}
