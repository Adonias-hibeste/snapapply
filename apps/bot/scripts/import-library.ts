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
import { importLibrary } from "@applyvue/db/v1/library";
import { loadEnv } from "../src/config/env.js";
import { v1Account } from "./v1Account.js";

const args = process.argv.slice(2).filter((a) => a !== "--");
const env = loadEnv();
const { db, workspaceId } = await v1Account(env, args, "import:library <email> [--hosted]");

const [me, proofs] = await Promise.all([
  readFile(join(env.PROFILE_DIR, "me.md"), "utf8"),
  readFile(join(env.PROFILE_DIR, "proofs.md"), "utf8"),
]);
const facts = factsFromMarkdown(me);
const projects = projectsFromProofs(proofs);
const added = await importLibrary(db, workspaceId, facts, projects);

console.log(
  `facts: ${String(added.facts)} added, ${String(facts.length - added.facts)} already there`,
);
console.log(
  `projects: ${String(added.projects)} added, ${String(projects.length - added.projects)} already there`,
);
