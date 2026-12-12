// The plans' monthly limits for the public pricing (M7 step 4, D87), read from the database
// function the limits are enforced by. Null when the database can't be reached, so the page
// still renders (with prices only).
import "server-only";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@applyvue/db/v1/database.types";
import { USAGE_METRICS, type UsageMetric } from "@applyvue/core/plans";
import { env } from "../env";

export type Catalog = Record<"free" | "pro", Record<UsageMetric, number | null>>;

export async function planCatalog(): Promise<Catalog | null> {
  try {
    const db = createClient<Database>(env.supabaseUrl(), env.supabasePublishableKey(), {
      auth: { persistSession: false },
    });
    const { data, error } = await db.rpc("plan_catalog");
    if (error) return null;
    const c = data as unknown as Catalog;
    return USAGE_METRICS.every((m) => m in c.free && m in c.pro) ? c : null;
  } catch {
    return null;
  }
}
