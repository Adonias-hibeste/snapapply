// Rate limits on the web (M7 step 1, D84). The rules and counters are in Postgres
// (`app.rate_rule`); this names the bucket and the subject. Addresses and emails are passed as
// keyed hashes, so the database never stores them. The lint rule allows the secret-key client here.
import "server-only";
import { createHmac } from "node:crypto";
import { headers } from "next/headers";
import { env } from "../env";
import { supabaseAdmin } from "../supabase/admin";
import type { supabaseServer } from "../supabase/server";

type UserDb = Awaited<ReturnType<typeof supabaseServer>>;
export type UserBucket = "user_ai" | "user_import" | "user_email" | "user_capture";
export type AnonBucket = "signin_email" | "signin_ip" | "public_ip" | "ping_ip";

export const SLOW_DOWN = "That's a lot in a short time. Wait a few minutes and try again.";

const keyed = (bucket: string, value: string) =>
  createHmac("sha256", env.shareSecret()).update(`rate:${bucket}:${value}`).digest("hex");

/** The request's address as the host reports it; "unknown" shares one bucket on purpose. */
export async function clientIp(): Promise<string> {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
}

/** True while the signed-in user is within the bucket's limit. Fails open on a database error. */
export async function withinUserLimit(db: UserDb, bucket: UserBucket): Promise<boolean> {
  const { data, error } = await db.rpc("my_rate_limit", { p_bucket: bucket });
  return error ? true : data;
}

/** True while this email or address is within the bucket's limit. Fails open on an error. */
export async function withinLimit(bucket: AnonBucket, value: string): Promise<boolean> {
  const { data, error } = await supabaseAdmin().rpc("rate_limit", {
    p_bucket: bucket,
    p_subject: keyed(bucket, value.trim().toLowerCase()),
  });
  return error ? true : data;
}
