import { createClient } from "@supabase/supabase-js";
import type { Database } from "./database.types.js";

// Secret-key client for the v1 project. It bypasses row-level security, so every caller must
// scope its queries to one workspace.
export function createV1Db(url: string, secretKey: string) {
  return createClient<Database>(url, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

export type V1Db = ReturnType<typeof createV1Db>;
