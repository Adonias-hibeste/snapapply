"use server";

import { field } from "../form";
import { createHash, randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "../auth/session";
import { env } from "../env";
import { supabaseServer } from "../supabase/server";
import { DEMO_REFUSAL } from "@/lib/demo/guard";
import { demoSession } from "@/lib/demo/session";

// Sessions -----------------------------------------------------------------------------------

export async function revokeSession(form: FormData): Promise<void> {
  if (await demoSession()) return;
  const id = field(form, "id");
  const { supabase } = await requireUser();
  await supabase.rpc("revoke_my_session", { session_id: id });
  revalidatePath("/app/settings");
}

export async function signOutOtherSessions(): Promise<void> {
  if (await demoSession()) return;
  const { supabase } = await requireUser();
  await supabase.auth.signOut({ scope: "others" });
  revalidatePath("/app/settings");
}

// Two-factor (TOTP) ---------------------------------------------------------------------------

export interface Enrollment {
  factorId: string;
  qrSvg: string;
  secret: string;
}

export async function startTotpEnrollment(): Promise<Enrollment | { error: string }> {
  if (await demoSession()) return { error: DEMO_REFUSAL };
  const { supabase } = await requireUser();
  // Drop any half-finished enrollment first; Supabase allows only one unverified factor.
  const { data: factors } = await supabase.auth.mfa.listFactors();
  for (const f of factors?.all ?? []) {
    if (f.status === "unverified") await supabase.auth.mfa.unenroll({ factorId: f.id });
  }
  const { data, error } = await supabase.auth.mfa.enroll({
    factorType: "totp",
    friendlyName: `Authenticator ${new Date().toISOString().slice(0, 10)}`,
  });
  if (error) return { error: "Couldn't start two-factor setup. Try again." };
  return { factorId: data.id, qrSvg: data.totp.qr_code, secret: data.totp.secret };
}

export async function verifyTotp(
  factorId: string,
  code: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const { supabase } = await requireUser();
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code: code.trim() });
  if (error)
    return {
      ok: false,
      error: "That code didn't match. Check the time on your phone and try again.",
    };
  revalidatePath("/app/settings");
  return { ok: true };
}

export async function removeTotp(form: FormData): Promise<void> {
  const { supabase } = await requireUser();
  await supabase.auth.mfa.unenroll({ factorId: field(form, "factorId") });
  revalidatePath("/app/settings");
}

// Code entry for sessions that still need the second step.
export async function passTotpChallenge(
  _prev: { error?: string },
  form: FormData,
): Promise<{ error?: string }> {
  const supabase = await supabaseServer();
  const { data } = await supabase.auth.mfa.listFactors();
  const factor = data?.totp[0];
  if (!factor) redirect("/app");
  const { error } = await supabase.auth.mfa.challengeAndVerify({
    factorId: factor.id,
    code: field(form, "code").trim(),
  });
  if (error) return { error: "That code didn't match. Try the newest one in your app." };
  redirect("/app");
}

// Telegram ------------------------------------------------------------------------------------

export interface TelegramLink {
  url: string;
  expiresAt: string;
}

// The token goes only into the t.me link; the database keeps its SHA-256 hash.
export async function createTelegramLink(): Promise<TelegramLink | { error: string }> {
  if (await demoSession()) return { error: DEMO_REFUSAL };
  const bot = env.botUsername();
  if (!bot) return { error: "The Telegram bot isn't configured." };
  const { supabase } = await requireUser();
  const token = randomBytes(16).toString("base64url");
  const hash = createHash("sha256").update(token).digest("hex");
  const { data, error } = await supabase.rpc("create_telegram_link_token", {
    token_hash: `\\x${hash}`,
  });
  if (error || typeof data !== "string") return { error: "Couldn't create the link. Try again." };
  return { url: `https://t.me/${bot}?start=link_${token}`, expiresAt: data };
}

export async function telegramLinked(): Promise<boolean> {
  const { supabase, user } = await requireUser();
  const { count } = await supabase
    .from("telegram_links")
    .select("chat_id", { count: "exact", head: true })
    .eq("user_id", user.id);
  return (count ?? 0) > 0;
}

export async function unlinkTelegram(): Promise<void> {
  const { supabase, user } = await requireUser();
  await supabase.from("telegram_links").delete().eq("user_id", user.id);
  revalidatePath("/app/settings");
}
