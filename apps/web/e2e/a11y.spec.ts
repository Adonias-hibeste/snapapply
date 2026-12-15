// Accessibility: no serious or critical axe findings (WCAG 2.2 A and AA) on the main pages, in
// light and dark.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const PAGES = [
  "/app",
  "/app/follow-ups",
  "/app/library",
  "/app/voice",
  "/app/stats",
  "/app/settings",
  "/app/jobs/new",
];

async function check(page: Page) {
  // Measure after entrance animations end, or faded-in items read as low contrast.
  await page.waitForFunction(() =>
    document.getAnimations().every((a) => a.playState !== "running"),
  );
  await page.waitForTimeout(600);
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  const bad = results.violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map((v) => ({
      rule: v.id,
      impact: v.impact,
      help: v.help,
      nodes: v.nodes.slice(0, 5).map((n) => n.target.join(" ")),
    }));
  expect(bad, JSON.stringify(bad, null, 2)).toEqual([]);
}

/** The first application on the tracker, for its detail and deal pages. */
async function firstApplication(page: Page): Promise<string> {
  await page.goto("/app?view=list");
  const href = await page.locator('a[href^="/app/applications/"]').first().getAttribute("href");
  if (!href) throw new Error("no application on the tracker");
  return href.split("?")[0] ?? href;
}

for (const scheme of ["light", "dark"] as const) {
  test.describe(`${scheme} mode`, () => {
    test.use({ colorScheme: scheme, reducedMotion: "reduce" });

    for (const path of PAGES) {
      test(`${path} has no serious axe findings`, async ({ page }) => {
        await page.goto(path);
        await page.waitForLoadState("networkidle");
        await check(page);
      });
    }

    test("application detail and deal pack have no serious axe findings", async ({ page }) => {
      const app = await firstApplication(page);
      await page.goto(app);
      await page.waitForLoadState("networkidle");
      await check(page);
      await page.goto(`${app}/deal`);
      await page.waitForLoadState("networkidle");
      await check(page);
    });
  });
}

test.describe("signed out", () => {
  test.use({ storageState: { cookies: [], origins: [] } });
  // /demo exists only where the demo is on (DEMO_MODE=on in .env.local).
  const demo = process.env.DEMO_MODE === "on" ? ["/demo"] : [];
  for (const path of ["/", "/sign-in", "/privacy", "/terms", "/refunds", ...demo]) {
    test(`${path} has no serious axe findings`, async ({ page }) => {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      await check(page);
    });
  }
});
