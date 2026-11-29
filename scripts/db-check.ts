import { loadEnv } from "../src/config/env.js";
import { createDb } from "../src/db/client.js";
import { SupabaseRepository } from "../src/db/supabaseRepository.js";
import { SupabaseUpdateStore } from "../src/db/updateStore.js";
import { testJob } from "../src/pipeline/testJob.js";

// Exercises every database call against the real project, then deletes what it created.
const env = loadEnv();
if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) throw new Error("Supabase is not set up");
const db = createDb(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
const repo = new SupabaseRepository(db);

function expect(what: string, ok: boolean): void {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
  if (!ok) process.exitCode = 1;
}

const updateId = -Date.now();
const messageId = -Date.now();
const before = await repo.getSettings();
expect("settings read", before.followupDays >= 1);

const created = await repo.createJob(testJob(), "db check");
try {
  expect("job created", created.status === "drafted" && created.note === "db check");
  const index = await repo.addDraft(created.id, {
    kind: "application",
    channel: "email",
    content: {
      plan: { proof_ids: [], must_include: [], tone: "plain" },
      subject: "Check",
      body: "Check body",
      form_answers: [],
      claims: [],
      gaps: [],
    },
    opening: "check body",
    unresolved: ["note"],
  });
  expect("draft saved", index === 0);
  await repo.updateJob(created.id, {
    status: "sent",
    sentAt: new Date(),
    followupDueAt: new Date(),
  });
  const read = await repo.getJob(created.id);
  expect("job read back", read?.status === "sent" && read.drafts[0]?.content.subject === "Check");
  expect(
    "recent jobs",
    (await repo.recentJobs(5)).some((j) => j.id === created.id),
  );
  expect(
    "sent jobs",
    (await repo.sentJobs()).some((j) => j.id === created.id),
  );
  expect(
    "status history",
    (await repo.statusEvents()).some((e) => e.jobId === created.id),
  );
  expect("last opening", (await repo.lastOpening()) === "check body");
  await repo.linkMessage(messageId, created.id);
  expect("message link", (await repo.jobIdByMessage(messageId)) === created.id);
  await repo.recordAiCall({
    jobId: created.id,
    stage: "draft",
    model: "check",
    inputTokens: 1,
    outputTokens: 1,
    costUsd: 0.001,
  });
  expect("cost sum", (await repo.costSince(new Date(Date.now() - 60_000))) >= 0.001);
  await repo.updateSettings({ followupDays: before.followupDays });
  expect("settings write", true);
  const updates = new SupabaseUpdateStore(db);
  expect(
    "update claimed once",
    (await updates.claim(updateId)) && !(await updates.claim(updateId)),
  );
  const anon = await db.storage.getBucket("private");
  expect("private bucket", anon.data?.public === false);
} finally {
  await db.from("ai_calls").delete().eq("job_id", created.id);
  await db.from("jobs").delete().eq("id", created.id);
  await db.from("processed_updates").delete().eq("update_id", updateId);
  expect("test rows removed", (await repo.getJob(created.id)) === undefined);
}
