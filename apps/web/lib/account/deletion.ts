"use server";

import { createHmac } from "node:crypto";
import { redirect } from "next/navigation";
import { env } from "../env";
import { cancelSubscriptionNow } from "../billing/paddle";
import { requireUser } from "../auth/session";
import { mailer } from "../mail/mailer";
import { CODE, signCode } from "../share/tokens";
import { deletionPlan, finishDeletion, removeFiles } from "./delete";
import { DEMO_REFUSAL } from "@/lib/demo/guard";
import { demoSession } from "@/lib/demo/session";

// Deleting an account (M6 step 5, D81).

/** Stored form of an email code: keyed with the server's secret and tied to the user. */
const codeHash = (userId: string, code: string) =>
  `\\x${createHmac("sha256", env.shareSecret()).update(`delete:${userId}:${code}`).digest("hex")}`;

type Result = { ok: true } | { ok: false; error: string };

/** Emails a 6-digit code, for users without an authenticator app. */
export async function sendDeletionCode(): Promise<Result> {
  if (await demoSession()) return { ok: false, error: DEMO_REFUSAL };
  const { supabase, user } = await requireUser();
  if (!user.email) return { ok: false, error: "Your account has no email address." };
  const code = signCode();
  const { error } = await supabase.rpc("request_deletion_code", {
    p_code_hash: codeHash(user.id, code),
  });
  if (error) {
    return error.code === "54000"
      ? { ok: false, error: "That's five codes this hour. Try again later." }
      : { ok: false, error: "Couldn't send a code. Try again." };
  }
  const text = [
    `Your code to delete your Applyvue account: ${code}`,
    "",
    "It works for ten minutes. If you didn't ask to delete your account, ignore this email",
    "and consider signing out of other devices in Settings.",
  ].join("\n");
  try {
    await mailer().send({
      fromName: "",
      to: user.email,
      subject: "Your code to delete your Applyvue account",
      text,
      html: `<p>Your code to delete your Applyvue account: <strong>${code}</strong></p><p>It works for ten minutes. If you didn't ask to delete your account, ignore this email and consider signing out of other devices in Settings.</p>`,
      idempotencyKey: `delete:${user.id}:${String(Date.now())}`,
    });
  } catch {
    return { ok: false, error: "Couldn't send the email. Try again." };
  }
  return { ok: true };
}

/**
 * Deletes the account after the user typed their email and gave a fresh code: cancels any
 * subscription (stops if that fails, so billing never outlives the account), deletes the files,
 * then the rows and the sign-in. Ends signed out on the sign-in page.
 */
export async function deleteAccount(confirmEmail: string, code: string): Promise<Result> {
  if (await demoSession()) return { ok: false, error: DEMO_REFUSAL };
  const { supabase, user } = await requireUser();
  if (!user.email || confirmEmail.trim().toLowerCase() !== user.email.toLowerCase()) {
    return { ok: false, error: "Type your email exactly as it is shown." };
  }
  if (!CODE.test(code.trim())) return { ok: false, error: "Enter the 6-digit code." };

  // A fresh second factor: the authenticator app if they have one, else the emailed code.
  const { data: factors } = await supabase.auth.mfa.listFactors();
  const totp = factors?.totp[0];
  if (totp) {
    const { error } = await supabase.auth.mfa.challengeAndVerify({
      factorId: totp.id,
      code: code.trim(),
    });
    if (error) return { ok: false, error: "That code didn't work. Try the current one." };
  } else {
    const { data } = await supabase.rpc("check_deletion_code", {
      p_code_hash: codeHash(user.id, code.trim()),
    });
    if (data === "wrong") return { ok: false, error: "That code isn't right." };
    if (data !== "ok") return { ok: false, error: "That code has expired. Send a new one." };
  }

  const plan = await deletionPlan(user.id);
  if (plan.shared.length) {
    return { ok: false, error: "Your workspace has other members. Remove them first." };
  }
  const live = plan.subscriptions;
  if (live.length) {
    if (!env.billingReady()) {
      return {
        ok: false,
        error: "Billing can't be reached to cancel your subscription. Try later.",
      };
    }
    try {
      for (const s of live) await cancelSubscriptionNow(s.id);
    } catch {
      return {
        ok: false,
        error: "Couldn't cancel your subscription, so nothing was deleted. Try again.",
      };
    }
  }
  try {
    const files = await removeFiles(plan.files);
    await finishDeletion(user.id, files, live.length > 0);
  } catch {
    return { ok: false, error: "Deleting didn't finish. Try again, or contact support." };
  }
  // The sign-in no longer exists; this clears the cookies.
  await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
  redirect("/sign-in?deleted=1");
}
