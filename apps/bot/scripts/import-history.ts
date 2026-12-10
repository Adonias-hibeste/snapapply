// One-time copy of the old bot history (jobs, drafts, status changes, pending reminders and
// message links) into the v1 workspace of the account with the given email, keeping the dates.
// Safe to repeat: jobs imported before are skipped.
//
//   pnpm --filter @applyvue/bot import:history you@example.com --dry-run           (count and check)
//   pnpm --filter @applyvue/bot import:history you@example.com --hosted            (the v1 project)
//
// Reads the old database (SUPABASE_URL) only. Prints counts only.

import { z } from "zod";
import { createDb } from "@applyvue/db/client";
import { SupabaseRepository } from "@applyvue/db/supabaseRepository";
import { importHistory, type OldMessage } from "@applyvue/db/v1/history";
import { loadEnv } from "../src/config/env.js";
import { v1Account } from "./v1Account.js";

const args = process.argv.slice(2).filter((a) => a !== "--");
const env = loadEnv();
if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
  throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (the old database) are needed.");
}
const account = await v1Account(env, args, "import:history <email> [--hosted] [--dry-run]");
const oldDb = createDb(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
const old = new SupabaseRepository(oldDb);

const total = await oldDb.from("jobs").select("id", { count: "exact", head: true });
if (total.error) throw new Error(`count old jobs failed: ${total.error.code}`);
const records = await old.recentJobs(10_000);
// The API returns at most 1000 rows a request; stop rather than import part of the history.
if (records.length !== total.count) {
  throw new Error(`read ${String(records.length)} of ${String(total.count)} old jobs`);
}
const events = await old.statusEvents();

const messages: OldMessage[] = [];
for (let from = 0; ; from += 1000) {
  const { data, error } = await oldDb
    .from("messages")
    .select("telegram_message_id, job_id")
    .not("job_id", "is", null)
    .order("telegram_message_id")
    .range(from, from + 999);
  if (error) throw new Error(`read old messages failed: ${error.code}`);
  const rows = z
    .array(z.object({ telegram_message_id: z.coerce.number(), job_id: z.string() }))
    .parse(data);
  messages.push(...rows.map((r) => ({ messageId: r.telegram_message_id, jobId: r.job_id })));
  if (rows.length < 1000) break;
}

const result = await importHistory(
  account.db,
  { workspaceId: account.workspaceId, userId: account.userId, chatId: env.OWNER_TELEGRAM_ID },
  { records, events, messages },
  { dryRun: args.includes("--dry-run") },
);
const { mismatched, ...counts } = result;
console.log({ ...counts, mismatched: mismatched.length, dryRun: args.includes("--dry-run") });
if (mismatched.length) {
  console.log("Nothing was written: some jobs would not read back unchanged.", mismatched);
  process.exitCode = 1;
}
