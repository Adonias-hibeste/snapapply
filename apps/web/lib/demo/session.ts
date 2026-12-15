import "server-only";
import { supabaseServer } from "../supabase/server";
import { isDemoUser } from "./guard";

/** True when this request is signed in to the demo account (D88). */
export async function demoSession(): Promise<boolean> {
  const supabase = await supabaseServer();
  const { data } = await supabase.auth.getUser();
  return isDemoUser(data.user);
}
