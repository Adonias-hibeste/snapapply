"use server";
import { redirect } from "next/navigation";
import { supabaseServer } from "../supabase/server";

/** Leaves the demo for the sign-in page, where a real account starts. */
export async function leaveDemo(): Promise<void> {
  const supabase = await supabaseServer();
  await supabase.auth.signOut({ scope: "local" });
  redirect("/sign-in");
}
