// The public demo (M7 step 5, D88): one shared account, marked as a demo in its app metadata,
// which only the server can set. In it, AI uses the free stand-in, nothing is emailed, nothing
// is uploaded, and the account itself (sign-in, billing, export, deletion) can't be changed.
import type { User } from "@supabase/supabase-js";

/** What a refused action says in the demo. */
export const DEMO_REFUSAL = "Not in the demo. Start free to do this with your own account.";

export const isDemoUser = (user: Pick<User, "app_metadata"> | null | undefined): boolean =>
  user?.app_metadata.demo === true;
