import { loadEnv } from "../src/config/env.js";
import { createDb } from "../src/db/client.js";
import { DatabaseDocs, FileDocs } from "../src/profile/docs.js";
import { pull, push } from "../src/profile/sync.js";

// npm run profile:push   local files -> database (what the live bot reads)
// npm run profile:pull   database -> local files (brings back samples added in Telegram)
const args = process.argv.slice(2).filter((a) => a !== "--");
const env = loadEnv();
if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) throw new Error("Supabase is not set up");
const local = new FileDocs(env.PROFILE_DIR);
const remote = new DatabaseDocs(createDb(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY));

const results = args.includes("pull")
  ? await pull(local, remote)
  : await push(local, remote, args.includes("--force"));

for (const [name, result] of Object.entries(results)) console.log(`${name}.md: ${result}`);
if (Object.values(results).includes("conflict")) {
  console.log(
    "\nThe live bot changed a file since your last sync. Run `npm run profile:pull` first, or push with --force to discard its changes.",
  );
  process.exitCode = 1;
}
