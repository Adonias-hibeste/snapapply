// Prepares the test account: created, past onboarding, filled with the demo data, then signed in
// through the real email link (read from Mailpit) and saved for the other tests.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { expect, test as setup } from "@playwright/test";
import { E2E_EMAIL, MAILPIT, supabaseEnv } from "./env";

const STATE = "e2e/.auth/user.json";

setup("test account is ready and signed in", async ({ page, request, context }) => {
  setup.setTimeout(120_000);
  const { url, key } = supabaseEnv();
  const admin = createClient(url, key, { auth: { persistSession: false } });

  const { data: list } = await admin.auth.admin.listUsers();
  let user = list.users.find((u) => u.email === E2E_EMAIL);
  if (!user) {
    const { data, error } = await admin.auth.admin.createUser({
      email: E2E_EMAIL,
      email_confirm: true,
    });
    if (error) throw error;
    user = data.user;
  }
  await admin
    .from("profiles")
    .update({ onboarded_at: "2026-12-01T09:00:00Z", display_name: "Lena Varga" })
    .eq("user_id", user.id);
  // Pro, so repeated runs never reach the Free plan's monthly AI limit.
  const { data: member } = await admin
    .from("members")
    .select("workspace_id")
    .eq("user_id", user.id)
    .single();
  if (member) {
    await admin
      .from("subscriptions")
      .upsert({ workspace_id: member.workspace_id, plan: "pro", status: "active" });
  }
  // The same made-up applications as the local demo (fixed text, so diffs are stable).
  execFileSync("pnpm", ["seed:demo", E2E_EMAIL], { stdio: "ignore", env: process.env });

  // Still signed in from an earlier run? Then keep that session (sign-in links are rate limited).
  if (existsSync(STATE)) {
    const saved = JSON.parse(readFileSync(STATE, "utf8")) as {
      cookies: Parameters<typeof context.addCookies>[0];
    };
    await context.addCookies(saved.cookies);
    await page.goto("/app");
    if (!page.url().includes("/sign-in")) return;
  }

  const since = new Date();
  await page.goto("/sign-in");
  await page.getByPlaceholder("you@example.com").fill(E2E_EMAIL);
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();

  // The newest sign-in email to the test account, sent after we asked.
  let link: string | undefined;
  await expect
    .poll(
      async () => {
        const res = await request.get(`${MAILPIT}/api/v1/search?query=to:${E2E_EMAIL}`);
        const found = (await res.json()) as {
          messages: { ID: string; Subject: string; Created: string }[];
        };
        const msg = found.messages.find(
          (m) =>
            /sign-in/i.test(m.Subject) && new Date(m.Created) >= new Date(since.getTime() - 2000),
        );
        if (!msg) return false;
        const full = (await (await request.get(`${MAILPIT}/api/v1/message/${msg.ID}`)).json()) as {
          HTML: string;
        };
        link = /href="([^"]+)"/.exec(full.HTML)?.[1]?.replaceAll("&amp;", "&");
        return Boolean(link);
      },
      { timeout: 20_000 },
    )
    .toBe(true);
  await page.goto(link ?? "");
  await page.waitForURL(/\/app/);
  await context.storageState({ path: STATE });
});
