// The AI edit diff view (M3 step 4): select a paragraph of a proposal, ask for "Shorter", and
// compare the review panel and the marked-up text. Uses the free stand-in, which is deterministic.
import { expect, test } from "@playwright/test";

test.use({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" });

test("AI edit diff view", async ({ page }) => {
  await page.goto("/app?view=list");
  // The first seeded application with a draft (the habit tracker brief).
  const href = await page
    .getByRole("link", { name: /Flutter developer for a fitness app/ })
    .first()
    .getAttribute("href");
  await page.goto((href ?? "").split("?")[0] ?? "");
  await page.getByRole("button", { name: "Edit", exact: true }).first().click();
  const editor = page.locator(".ProseMirror");
  await expect(editor).toBeVisible();

  await editor.locator("p").nth(1).click({ clickCount: 3 });
  const bar = page.getByRole("toolbar", { name: "Edit with AI" });
  await bar.getByRole("button", { name: "Shorter" }).click();
  await expect(page.getByRole("button", { name: /Apply/ })).toBeVisible({ timeout: 15_000 });
  await page.mouse.move(0, 0);

  const panel = page
    .locator("div.rounded-card", { has: page.getByRole("button", { name: /Apply/ }) })
    .last();
  await expect(panel).toHaveScreenshot("diff-panel.png");
  await expect(editor).toHaveScreenshot("diff-text.png");

  // Leave the proposal as it was.
  await page.getByRole("button", { name: /Discard/ }).click();
});
