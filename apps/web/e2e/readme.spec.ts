// The README's screenshots (M7 step 6), taken from the public demo so they never show real data.
//
//   SHOTS=1 npx playwright test --project=readme      # needs DEMO_MODE=on and the worker's demo
//
// Writes PNGs to docs/screenshots at 1600x900 (16:9), plus one phone-sized tracker (9:16).
import { expect, test, type Page } from "@playwright/test";

test.skip(process.env.SHOTS !== "1", "README screenshots: run with SHOTS=1");
test.use({ viewport: { width: 1600, height: 900 }, reducedMotion: "reduce" });

const OUT = "../../docs/screenshots";

async function openDemo(page: Page) {
  await page.goto("/demo");
  await page.getByRole("button", { name: "Open the demo" }).click();
  await page.waitForURL("**/app");
}

async function shot(page: Page, name: string) {
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => document.fonts.ready);
  // The demo banner is for visitors; the README explains the demo itself.
  await page.addStyleTag({ content: "[role=note],nextjs-portal{display:none!important}" });
  await page.screenshot({ path: `${OUT}/${name}.png` });
}

const appHref = (page: Page, title: string) =>
  page
    .getByRole("link", { name: new RegExp(title) })
    .first()
    .getAttribute("href");

test("home page", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/");
  await shot(page, "home");
});

test("app screens", async ({ page }) => {
  test.setTimeout(120_000);
  await page.emulateMedia({ colorScheme: "dark" });
  await openDemo(page);
  await shot(page, "tracker");

  const booking = await appHref(page, "Booking app for a physio clinic");
  expect(booking).toBeTruthy();
  await page.goto(`${String(booking)}/deal`);
  await shot(page, "deal-pack");

  await page.goto("/app");
  const draft = await appHref(page, "Flutter developer for a fitness app");
  await page.goto(String(draft));
  await shot(page, "application");

  await page.goto("/app/library");
  await shot(page, "library");
  await page.goto("/app/stats");
  await shot(page, "stats");

  await page.setViewportSize({ width: 450, height: 800 });
  await page.goto("/app");
  await shot(page, "tracker-phone");
});
