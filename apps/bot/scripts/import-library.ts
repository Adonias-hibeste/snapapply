// One-time import of the profile markdown (me.md, proofs.md) into the v1 proof library of the
// account with the given email. Safe to repeat: facts and projects that already exist (by key)
// are left as they are.
//
//   pnpm --filter @applyvue/bot import:library you@example.com            (local Supabase)
//   pnpm --filter @applyvue/bot import:library you@example.com --hosted   (the v1 project)
//
// Run `pnpm --filter @applyvue/bot profile:pull` first if the live bot changed the profile.
// Prints counts only, never the facts themselves.

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { factsFromMarkdown, projectsFromProofs } from "@applyvue/core/library";
import { createV1Db } from "@applyvue/db/v1/client";
import { importLibrary } from "@applyvue/db/v1/library";
import { loadEnv } from "../src/config/env.js";

const args = process.argv.slice(2).filter((a) => a !== "--");
const email = args.find((a) => !a.startsWith("--"));
const hosted = args.includes("--hosted");
const env = loadEnv();
const url = env.SUPABASE_V1_URL ?? "";
const key = env.SUPABASE_V1_SECRET_KEY ?? "";
if (!email || !url || !key) {
  throw new Error(
    "usage: import:library <email> [--hosted], with SUPABASE_V1_URL and SUPABASE_V1_SECRET_KEY set",
  );
}
// A hosted project is only written to when asked for by name.
const local = /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(url);
if (!local && !hosted) throw new Error(`${url} is not local; pass --hosted to import there.`);
if (local && hosted) throw new Error("--hosted was passed but SUPABASE_V1_URL is local.");

const db = createV1Db(url, key);
const { data: users, error: usersError } = await db.auth.admin.listUsers({ perPage: 1000 });
if (usersError) throw usersError;
const user = users.users.find((u) => u.email?.toLowerCase() === email.toLowerCase());
if (!user) throw new Error("No account with that email: sign in to the web app once first.");
const { data: member, error: memberError } = await db
  .from("members")
  .select("workspace_id")
  .eq("user_id", user.id)
  .eq("role", "owner")
  .single();
if (memberError) throw new Error(`workspace lookup failed: ${memberError.code}`);

const [me, proofs] = await Promise.all([
  readFile(join(env.PROFILE_DIR, "me.md"), "utf8"),
  readFile(join(env.PROFILE_DIR, "proofs.md"), "utf8"),
]);
const facts = factsFromMarkdown(me);
const projects = projectsFromProofs(proofs);
const added = await importLibrary(db, member.workspace_id, facts, projects);

console.log(
  `facts: ${String(added.facts)} added, ${String(facts.length - added.facts)} already there`,
);
console.log(
  `projects: ${String(added.projects)} added, ${String(projects.length - added.projects)} already there`,
);
