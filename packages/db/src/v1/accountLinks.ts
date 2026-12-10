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

  async addProjectNote(chatId: number, text: string): Promise<boolean> {
    const { data: link, error } = await this.db
      .from("telegram_links")
      .select("workspace_id")
      .eq("chat_id", chatId)
      .maybeSingle();
    if (error) throw new Error(`telegram_links lookup failed: ${error.code}`);
    if (!link) return false;
    const { error: insertError } = await this.db.from("knowledge_sources").insert({
      workspace_id: link.workspace_id,
      kind: "telegram",
      body: text,
      label: text.split("\n")[0]?.slice(0, 60) ?? "From Telegram",
      // The worker tells this chat when it has read the note.
      reply_chat_id: chatId,
    });
    if (insertError) throw new Error(`knowledge_sources insert failed: ${insertError.code}`);
    return true;
  }
}
