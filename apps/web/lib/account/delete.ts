// Account deletion's steps that skip row-level security (M6 step 5, D81): what will be
// deleted, removing the files through Storage, and the final delete. The lint rule allows the
// secret-key client in this file; callers check who the user is and that they confirmed.
import "server-only";
import { supabaseAdmin } from "../supabase/admin";

export interface DeletionPlan {
  workspaces: string[];
  shared: string[];
  files: { bucket: string; name: string }[];
  subscriptions: { id: string; status: string }[];
}

export async function deletionPlan(userId: string): Promise<DeletionPlan> {
  const { data, error } = await supabaseAdmin().rpc("account_deletion_plan", {
    p_user_id: userId,
  });
  if (error) throw new Error("could not read what to delete");
  return data as unknown as DeletionPlan;
}

/** Deletes the files, a hundred at a time per bucket. Returns how many. */
export async function removeFiles(files: DeletionPlan["files"]): Promise<number> {
  const storage = supabaseAdmin().storage;
  const byBucket = new Map<string, string[]>();
  for (const f of files) byBucket.set(f.bucket, [...(byBucket.get(f.bucket) ?? []), f.name]);
  for (const [bucket, names] of byBucket) {
    for (let i = 0; i < names.length; i += 100) {
      const { error } = await storage.from(bucket).remove(names.slice(i, i + 100));
      if (error) throw new Error("could not delete files");
    }
  }
  return files.length;
}

/** Deletes the workspaces' rows and the sign-in in one transaction. */
export async function finishDeletion(
  userId: string,
  files: number,
  hadSubscription: boolean,
): Promise<void> {
  const { error } = await supabaseAdmin().rpc("finish_account_deletion", {
    p_user_id: userId,
    p_files: files,
    p_had_subscription: hadSubscription,
  });
  if (error) throw new Error("could not delete the account");
}
