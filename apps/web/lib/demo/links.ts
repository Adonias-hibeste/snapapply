import "server-only";
import { supabaseAdmin } from "../supabase/admin";
import { TOKEN, tokenHash } from "../share/tokens";

/** Whether a proof or deal link belongs to the public demo (D88). False when unsure. */
export async function linkIsDemo(token: string): Promise<boolean> {
  if (!TOKEN.test(token)) return false;
  const { data, error } = await supabaseAdmin().rpc("share_link_is_demo", {
    p_token_hash: tokenHash(token),
  });
  return !error && data;
}
