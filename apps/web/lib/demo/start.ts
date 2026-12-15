"use server";
// Opens the public demo (M7 step 5, D88): signs this browser in to the shared demo account
// without email. The server makes a one-time link for the demo address and redeems it at once,
// so no link ever leaves the server. The demo is built first if the worker hasn't yet.
import { redirect } from "next/navigation";
import { DEMO_EMAIL, demoWorkspace, ensureDemoUser, resetDemo } from "@applyvue/db/v1/demo";
import { env } from "../env";
import { clientIp, withinLimit } from "../security/rate";
import { supabaseAdmin } from "../supabase/admin";
import { supabaseServer } from "../supabase/server";

export async function startDemo(): Promise<void> {
  if (!env.demoEnabled()) redirect("/");
  if (!(await withinLimit("signin_ip", await clientIp()))) redirect("/demo?busy=1");
  const admin = supabaseAdmin();
  const userId = await ensureDemoUser(admin);
  if (!(await demoWorkspace(admin, userId))) await resetDemo(admin);
  const { data, error } = await admin.auth.admin.generateLink({
    type: "magiclink",
    email: DEMO_EMAIL,
  });
  if (error) redirect("/demo?failed=1");
  const supabase = await supabaseServer();
  await supabase.auth.signOut({ scope: "local" });
  const { error: verifyError } = await supabase.auth.verifyOtp({
    type: "magiclink",
    token_hash: data.properties.hashed_token,
  });
  if (verifyError) redirect("/demo?failed=1");
  redirect("/app");
}
