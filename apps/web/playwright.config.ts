// Browser tests (M7 step 2, D85): accessibility (axe) on the main pages, and screenshots of the
// deal documents in all six themes, the signed PDF's pages and the AI edit diff view.
//
//   pnpm --filter @applyvue/web e2e              # against the dev server on :3100
//   pnpm --filter @applyvue/web e2e:update       # accept new screenshots
//
// Needs the local Supabase stack. Screenshots are kept per platform (darwin locally, linux in
// CI), because fonts render differently.
import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { defineConfig, devices } from "@playwright/test";

// The same env files the app uses (Playwright doesn't read them itself).
for (const file of [".env.local", "../../.env"]) {
  const path = new URL(file, import.meta.url);
  if (!existsSync(path)) continue;
  for (const [k, v] of Object.entries(parseEnv(readFileSync(path, "utf8")))) process.env[k] ??= v;
}

const ci = Boolean(process.env.CI);
const baseURL = process.env.E2E_BASE_URL ?? "http://localhost:3100";

export default defineConfig({
  testDir: "e2e",
  outputDir: "test-results",
  fullyParallel: false,
  workers: 1,
  retries: ci ? 1 : 0,
  reporter: ci ? [["list"], ["html", { open: "never" }]] : "list",
  expect: { toHaveScreenshot: { maxDiffPixelRatio: 0.005, animations: "disabled" } },
  use: {
    baseURL,
    // Locally the installed Chrome; CI installs Playwright's Chromium.
    ...(ci ? {} : { channel: "chrome" }),
    trace: "retain-on-failure",
  },
  projects: [
    { name: "setup", testMatch: /auth\.setup\.ts/ },
    {
      name: "documents",
      testMatch: /documents\.spec\.ts/,
      use: { ...devices["Desktop Chrome"], ...(ci ? {} : { channel: "chrome" }) },
    },
    {
      name: "app",
      testMatch: /(a11y|diff|perf)\.spec\.ts/,
      dependencies: ["setup"],
      use: {
        ...devices["Desktop Chrome"],
        ...(ci ? {} : { channel: "chrome" }),
        storageState: "e2e/.auth/user.json",
      },
    },
    {
      // README screenshots from the public demo (M7 step 6): SHOTS=1 with DEMO_MODE=on.
      name: "readme",
      testMatch: /readme\.spec\.ts/,
      use: { ...(ci ? {} : { channel: "chrome" }) },
    },
  ],
  webServer: {
    command: ci ? "pnpm start" : "pnpm dev",
    url: `${baseURL}/sign-in`,
    reuseExistingServer: !ci,
    timeout: 180_000,
  },
});
