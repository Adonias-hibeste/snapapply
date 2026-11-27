import { createClient } from "@supabase/supabase-js";

export function createDb(url: string, serviceRoleKey: string) {
  return createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

export type Db = ReturnType<typeof createDb>;
