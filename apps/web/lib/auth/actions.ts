"use server";

import { field } from "../form";
import { redirect } from "next/navigation";
import { env } from "../env";
import { supabaseServer } from "../supabase/server";
import { safeNext } from "./session";
import { clientIp, withinLimit } from "../security/rate";

export interface EmailState {
  status: "idle" | "sent" | "error";
  email?: string;
  message?: string;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function signInWithEmail(_prev: EmailState, form: FormData): Promise<EmailState> {
  const email = field(form, "email").trim().toLowerCase();
  if (!EMAIL.test(email) || email.length > 254) {
    return { status: "error", message: "Enter a valid email address." };
  }
  const next = safeNext(field(form, "next"));
  // Our own limits per address and per sender, before Supabase's project-wide email quota.
  const ip = await clientIp();
  if (!(await withinLimit("signin_ip", ip)) || !(await withinLimit("signin_email", email))) {
    return {
      status: "error",
      message: "Too many sign-in links. Wait a few minutes and try again.",
    };
  }
  const supabase = await supabaseServer();
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: {
      emailRedirectTo: `${env.siteUrl()}/auth/callback?next=${encodeURIComponent(next)}`,
      shouldCreateUser: true,
    },
  });
  if (error) {
    // Rate limits are the usual cause; the exact reason is not shown to avoid leaking details.
    return {
      status: "error",
      message:
        error.status === 429
          ? "Too many attempts. Wait a minute and try again."
          : "We couldn't send the link. Try again.",
    };
  }
  return { status: "sent", email };
}

export async function signInWithGoogle(form: FormData): Promise<void> {
  const next = safeNext(field(form, "next"));
  const supabase = await supabaseServer();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: `${env.siteUrl()}/auth/callback?next=${encodeURIComponent(next)}` },
  });
  if (error) redirect("/sign-in?error=google");
  redirect(data.url);
}

export async function signOut(): Promise<void> {
  const supabase = await supabaseServer();
  await supabase.auth.signOut({ scope: "local" });
  redirect("/sign-in");
}
