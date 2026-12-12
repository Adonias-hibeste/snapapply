// Visual tests for what clients receive (M7 step 2): each deal document in all six themes, and
// the pages of the signed PDF (the signed documents, then the certificate) as the worker's
// Chrome prints them. Rendered straight from @applyvue/core, so no server or data is needed.
import { expect, test, type Page } from "@playwright/test";
import { check } from "@applyvue/core/deal/checker";
import { contractTemplate } from "@applyvue/core/deal/contract";
import { budgetTemplate, timelineTemplate } from "@applyvue/core/deal/document";
import { THEMES, renderDocument } from "@applyvue/core/deal/render";
import { certificateHtml, signedPacket } from "@applyvue/core/deal/sign";
import { testDeal } from "@applyvue/core/deal/testDeal";

// Fixed ids and data, so the pages are the same on every run.
const ids = () => {
  let n = 0;
  return () => `b${String(++n)}`;
};
const base = testDeal();
const deal = testDeal({
  terms: { ...base.terms, providerName: "Lena Varga", governingLaw: "England and Wales" },
});
const ctx = { deal, result: check(deal) };

test.use({ viewport: { width: 900, height: 1200 } });

async function show(page: Page, html: string) {
  await page.setContent(html, { waitUntil: "load" });
  await page.evaluate(() => document.fonts.ready);
}

for (const theme of THEMES) {
  test(`budget in the ${theme} theme`, async ({ page }) => {
    await show(page, renderDocument(budgetTemplate(ids()), ctx, theme, "Budget"));
    await expect(page).toHaveScreenshot(`budget-${theme}.png`, { fullPage: true });
  });
}

test("timeline and contract in the plain theme", async ({ page }) => {
  await show(page, renderDocument(timelineTemplate(ids()), ctx, "plain", "Timeline"));
  await expect(page).toHaveScreenshot("timeline-plain.png", { fullPage: true });
  await show(
    page,
    renderDocument(contractTemplate("fixed_price", ids()), ctx, "plain", "Contract"),
  );
  await expect(page).toHaveScreenshot("contract-plain.png", { fullPage: true });
});

test("signed PDF pages", async ({ page }) => {
  await page.emulateMedia({ media: "print" });
  const packet = signedPacket({
    deal,
    addons: ["a1"],
    documents: [
      { kind: "budget", content: budgetTemplate(ids()) },
      { kind: "contract", content: contractTemplate("fixed_price", ids()) },
    ],
    theme: "studio",
    title: "Booking app for Harbor Clinics",
  });
  await show(page, packet);
  await expect(page).toHaveScreenshot("signed-documents.png", { fullPage: true });

  const signedAt = "2027-01-03T10:15:00.000Z";
  await show(
    page,
    certificateHtml({
      title: "Booking app for Harbor Clinics",
      version: 2,
      sha256: "9f2c4e1b7a0d3e5f8a6b2c9d1e4f7a0b3c6d9e2f5a8b1c4d7e0f3a6b9c2d5e8f",
      frozenAt: "2027-01-03T09:58:00.000Z",
      completedAt: "2027-01-03T11:02:00.000Z",
      signatures: [
        {
          party: "client",
          name: "Mara Ortiz",
          email: "mara@harbor.example",
          method: "drawn",
          drawing: "M40 150 L90 60 L130 140 L170 70 L220 150 M260 120 L360 118",
          consent: "I agree to sign electronically.",
          signedAt,
          ip: "203.0.113.7",
          userAgent: "Mozilla/5.0 (Macintosh) Safari/605.1",
          codeVerifiedAt: "2027-01-03T10:14:30.000Z",
        },
        {
          party: "freelancer",
          name: "Lena Varga",
          email: "lena@example.test",
          method: "typed",
          drawing: null,
          consent: "I agree to sign electronically.",
          signedAt: "2027-01-03T11:02:00.000Z",
          ip: "198.51.100.4",
          userAgent: "Mozilla/5.0 (Windows NT 10.0) Chrome/131.0",
          codeVerifiedAt: null,
        },
      ],
      codes: [
        {
          email: "mara@harbor.example",
          sentAt: "2027-01-03T10:12:00.000Z",
          usedAt: "2027-01-03T10:14:30.000Z",
        },
      ],
    }),
  );
  await expect(page).toHaveScreenshot("signed-certificate.png", { fullPage: true });
});
