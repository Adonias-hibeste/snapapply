"use server";

import { withinUserLimit } from "@/lib/security/rate";

import { revalidatePath } from "next/cache";
import { requireUser } from "../auth/session";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Asks the worker to score a job again, for example after the library changed. */
export async function scoreAgain(jobId: string): Promise<void> {
  if (!UUID.test(jobId)) return;
  const { supabase } = await requireUser();
  if (!(await withinUserLimit(supabase, "user_import"))) return;
  await supabase
    .from("jobs")
    .update({ fit_status: "pending", fit_error: null })
    .eq("id", jobId)
    .or("fit_status.is.null,fit_status.in.(done,failed)");
  revalidatePath("/app", "layout");
}
