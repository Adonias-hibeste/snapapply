// Shared by the one-time import scripts: the v1 client and the workspace owned by an email.
import { createV1Db, type V1Db } from "@applyvue/db/v1/client";
import type { Env } from "../src/config/env.js";

export interface V1Account {
  db: V1Db;
  workspaceId: string;
  userId: string;
}

export async function v1Account(env: Env, args: string[], usage: string): Promise<V1Account> {
  const email = args.find((a) => !a.startsWith("--"));
  const hosted = args.includes("--hosted");
  const url = env.SUPABASE_V1_URL ?? "";
  const key = env.SUPABASE_V1_SECRET_KEY ?? "";
  if (!email || !url || !key) {
    throw new Error(`usage: ${usage}, with SUPABASE_V1_URL and SUPABASE_V1_SECRET_KEY set`);
  }
  // A hosted project is only written to when asked for by name.
  const local = /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(url);
  if (!local && !hosted) throw new Error(`${url} is not local; pass --hosted to import there.`);
  if (local && hosted) throw new Error("--hosted was passed but SUPABASE_V1_URL is local.");

  const db = createV1Db(url, key);
  const { data: users, error: usersError } = await db.auth.admin.listUsers({ perPage: 1000 });
  if (usersError) throw usersError;
  const user = users.users.find((u) => u.email?.toLowerCase() === email.toLowerCase());
  if (!user) throw new Error("No account with that email: sign in to the web app once first.");
  const { data: member, error: memberError } = await db
    .from("members")
    .select("workspace_id")
    .eq("user_id", user.id)
    .eq("role", "owner")
    .single();
  if (memberError) throw new Error(`workspace lookup failed: ${memberError.code}`);
  return { db, workspaceId: member.workspace_id, userId: user.id };
}
