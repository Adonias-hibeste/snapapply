// Captures the app's screens from demo data for the video, at 2x (desktop) and 3x (phone).
// Needs `DEMO=1 PORT=3010 pnpm dev:api` and `API_PORT=3010 pnpm dev:web` running.
// Writes public/shots/*.png and public/shots/meta.json (positions of things the video points at).
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium, type Page } from "playwright-core";

const APP = process.env.APP_URL ?? "http://localhost:5173/app";
// fileURLToPath decodes the space in "portfolio projects", .pathname would not.
const OUT = fileURLToPath(new URL("./public/shots/", import.meta.url));
const browserPath = process.env.CHROME_PATH;
if (!browserPath) throw new Error("Set CHROME_PATH to a Chrome or Chrome Headless Shell binary.");

type Rect = { x: number; y: number; width: number; height: number };
const meta: Record<string, Record<string, Rect>> = {};

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: browserPath });

async function rectOf(page: Page, selector: string): Promise<Rect> {
  const box = await page.locator(selector).first().boundingBox();
  if (!box) throw new Error(`Not found: ${selector}`);
  return box;
}

async function shot(page: Page, name: string, targets: Record<string, string> = {}, full = false) {
  // Let entrance animations and count-ups finish.
  await page.waitForTimeout(2200);
  await page.screenshot({ path: `${OUT}${name}.png`, fullPage: full });
  meta[name] = {};
  for (const [key, selector] of Object.entries(targets)) {
    meta[name][key] = await rectOf(page, selector);
  }
  console.log("captured", name);
}

// Desktop
{
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 2,
    colorScheme: "dark",
  });
  const page = await context.newPage();
  await page.goto(`${APP}/`);
  await page.getByRole("button", { name: "Sign in for local development" }).click();
  await page.getByRole("heading", { name: "Applications" }).waitFor();

  const card = (text: string) => `a:has-text("${text}")`;
  await shot(page, "board", {
    northwind: card("Senior Flutter Developer"),
    sentColumn: 'section[aria-label="Sent"]',
    sentFirst: `section[aria-label="Sent"] a >> nth=0`,
    nav_followups: 'nav[aria-label="Main"] >> a:has-text("Follow-ups")',
    nav_stats: 'nav[aria-label="Main"] >> a:has-text("Stats")',
    nav_evals: 'nav[aria-label="Main"] >> a:has-text("Evals")',
    search: 'input[type="search"]',
  });

  // The application page, before it is sent.
  await page.locator(card("Senior Flutter Developer")).click();
  await page.getByRole("heading", { name: "Senior Flutter Developer" }).waitFor();
  await shot(
    page,
    "detail",
    {
      message: 'section:has([role="tablist"])',
      fit: 'section:has(h2:text-is("Fit"))',
      quality: 'section:has(h2:text-is("Quality checks"))',
      gaps: 'section:has(h2:text-is("Only for you"))',
      details: 'section:has(h2:text-is("From the post"))',
      markSent: 'button:has-text("Mark as sent")',
      copy: 'button:has-text("Copy")',
    },
    true,
  );

  // Back to the board, then move the card to Sent the way the drag would.
  await page.goto(`${APP}/`);
  await page.getByRole("heading", { name: "Applications" }).waitFor();
  const id = await page
    .locator(card("Senior Flutter Developer"))
    .getAttribute("href")
    .then((href) => href?.split("/").pop());
  await page.evaluate(
    (appId) =>
      fetch(`/api/applications/${appId ?? ""}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ status: "sent" }),
      }),
    id,
  );
  await page.reload();
  await page.getByRole("heading", { name: "Applications" }).waitFor();
  await shot(page, "board-after", { northwind: card("Senior Flutter Developer") });

  await page.goto(`${APP}/follow-ups`);
  await shot(page, "followups", {
    due: 'section[aria-label="Due now"]',
    draftButton: 'section[aria-label="Due now"] button:has-text("Draft follow-up")',
  });

  await page.goto(`${APP}/stats`);
  await page.waitForTimeout(800);
  await shot(page, "stats", {
    tiles: "main > div > div >> nth=0",
    weeks: 'section:has(h2:text-is("Applications per week"))',
    funnel: 'section:has(h2:text-is("From draft to offer"))',
    platforms: 'section:has(h2:text-is("By platform"))',
  });

  await page.goto(`${APP}/evals`);
  await page.waitForTimeout(800);
  await shot(
    page,
    "evals",
    {
      headline: "main > div > div >> nth=0",
      perCheck: 'section:has(h2:text-is("End to end, per check"))',
      truth: 'section:has(h2:text-is("Truth review"))',
      changes: 'section:has(h2:text-is("What the evaluations changed"))',
    },
    true,
  );

  await page.goto(`${APP}/settings`);
  await shot(page, "settings");
  await context.close();
}

// Phone, as the app looks inside Telegram.
{
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    colorScheme: "dark",
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  await page.goto(`${APP}/`);
  await page.getByRole("button", { name: "Sign in for local development" }).click();
  await page.getByRole("heading", { name: "Applications" }).waitFor();
  await page.getByRole("radio", { name: "List" }).click();
  await shot(page, "phone-list");
  await page.locator('a:has-text("Mobile Engineer")').first().click();
  await page.getByRole("heading", { name: "Mobile Engineer" }).waitFor();
  await shot(page, "phone-detail");
  // Leave the saved view as the board for next time.
  await page.goto(`${APP}/`);
  await page.getByRole("radio", { name: "Board" }).click();
  await page.goto(`${APP}/stats`);
  await page.waitForTimeout(800);
  await shot(page, "phone-stats");
  await context.close();
}

writeFileSync(`${OUT}meta.json`, JSON.stringify(meta, null, 2));
await browser.close();
