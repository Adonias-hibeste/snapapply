// Runs the web app on this machine against the hosted v1 Supabase project instead of the local
// stack. Takes only the two public values from the repo's .env, so no secret key reaches the app.
// Sign-in needs http://localhost:3100/** in the project's redirect URLs (Supabase dashboard,
// Authentication > URL Configuration).
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const wanted = ["SUPABASE_V1_URL", "SUPABASE_V1_PUBLISHABLE_KEY"];
const values = Object.fromEntries(
  readFileSync(new URL("../../../.env", import.meta.url), "utf8")
    .split("\n")
    .map((line) => /^([A-Z0-9_]+)=(.*)$/.exec(line.trim()))
    .flatMap((m) => (m?.[1] && m[2] !== undefined && wanted.includes(m[1]) ? [m] : []))
    .map((m) => [m[1], (m[2] ?? "").replace(/^["']|["']$/g, "")]),
) as Record<string, string | undefined>;
const missing = wanted.filter((name) => !values[name]);
if (missing.length) throw new Error(`.env is missing ${missing.join(", ")}`);
if (!values.SUPABASE_V1_URL?.startsWith("https://")) {
  throw new Error("SUPABASE_V1_URL in .env is not the hosted project");
}

// Values already in the environment win over .env.local, so the local stack is not used.
const next = createRequire(import.meta.url).resolve("next/dist/bin/next");
spawn(process.execPath, [next, "dev", "--webpack", "--port", "3100"], {
  stdio: "inherit",
  env: { ...process.env, ...values, APP_URL: "http://localhost:3100" },
}).on("exit", (code) => process.exit(code ?? 0));
