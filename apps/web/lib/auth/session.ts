import "server-only";
import { redirect } from "next/navigation";
import { supabaseServer } from "../supabase/server";

// The signed-in user for an app page. Sends people without a session to sign-in, and people with
// two-factor turned on to the code screen until this session has passed it.
export async function requireUser() {
  const supabase = await supabaseServer();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/sign-in");
  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal?.nextLevel === "aal2" && aal.currentLevel !== "aal2") redirect("/mfa");
  return { supabase, user: data.user };
}

// Only same-site paths are allowed after sign-in, so a crafted link cannot bounce people
// to another site.
export function safeNext(value: string | null | undefined): string {
  if (!value?.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return "/app";
  return value;
}
