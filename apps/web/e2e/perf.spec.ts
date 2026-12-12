// Page budgets (M7 step 3, D86): each main page is loaded several times on the production build;
// the p50 and p95 of server response, largest paint and load must stay under budget, and the
// JavaScript a page downloads must stay under its size budget. Results go to
// test-results/perf.json. Only meaningful against `next start`, so it runs when PERF=1 (CI).
import { writeFileSync, mkdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

test.skip(!process.env.PERF, "page budgets run against the production build (PERF=1)");
test.use({ viewport: { width: 1280, height: 900 } });

const RUNS = 8;
// Milliseconds on CI's machine against a local database; generous enough not to flake,
// tight enough to catch a page that gets several times slower.
const BUDGET = {
  ttfb: { p50: 400, p95: 900 },
  lcp: { p50: 1200, p95: 2000 },
  load: { p50: 1500, p95: 2500 },
};
// Compressed JavaScript per page, in kilobytes.
const JS_KB = 300;

const PAGES = ["/app", "/app/follow-ups", "/app/library", "/app/stats", "/app/settings"];

const pct = (v: number[], p: number) =>
  [...v].sort((a, b) => a - b)[Math.min(v.length - 1, Math.ceil((p / 100) * v.length) - 1)] ?? NaN;

async function measure(page: Page, path: string) {
  await page.goto(path, { waitUntil: "load" });
  return page.evaluate(
    () =>
      new Promise<{ ttfb: number; lcp: number; load: number; jsKb: number }>((done) => {
        const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming;
        const js = (performance.getEntriesByType("resource") as PerformanceResourceTiming[])
          .filter((r) => r.initiatorType === "script" || r.name.endsWith(".js"))
          .reduce((s, r) => s + r.encodedBodySize, 0);
        let lcp = 0;
        new PerformanceObserver((list) => {
          for (const e of list.getEntries()) lcp = Math.max(lcp, e.startTime);
        }).observe({ type: "largest-contentful-paint", buffered: true });
        setTimeout(() => {
          done({
            ttfb: nav.responseStart - nav.startTime,
            lcp,
            load: nav.loadEventEnd - nav.startTime,
            jsKb: js / 1024,
          });
        }, 300);
      }),
  );
}

const report: Record<string, unknown> = {};

test.afterAll(() => {
  mkdirSync("test-results", { recursive: true });
  writeFileSync("test-results/perf.json", JSON.stringify(report, null, 2));
});

for (const path of PAGES) {
  test(`${path} stays within its budgets`, async ({ page }) => {
    await measure(page, path); // warm the server's caches once
    const runs = [];
    for (let i = 0; i < RUNS; i++) runs.push(await measure(page, path));
    const row = {
      ttfb: {
        p50: pct(
          runs.map((r) => r.ttfb),
          50,
        ),
        p95: pct(
          runs.map((r) => r.ttfb),
          95,
        ),
      },
      lcp: {
        p50: pct(
          runs.map((r) => r.lcp),
          50,
        ),
        p95: pct(
          runs.map((r) => r.lcp),
          95,
        ),
      },
      load: {
        p50: pct(
          runs.map((r) => r.load),
          50,
        ),
        p95: pct(
          runs.map((r) => r.load),
          95,
        ),
      },
      jsKb: Math.max(...runs.map((r) => r.jsKb)),
    };
    report[path] = row;
    console.log(
      `${path.padEnd(16)} ttfb ${row.ttfb.p50.toFixed(0)}/${row.ttfb.p95.toFixed(0)} ms  lcp ${row.lcp.p50.toFixed(0)}/${row.lcp.p95.toFixed(0)} ms  load ${row.load.p50.toFixed(0)}/${row.load.p95.toFixed(0)} ms  js ${row.jsKb.toFixed(0)} KB`,
    );
    for (const k of ["ttfb", "lcp", "load"] as const) {
      expect.soft(row[k].p50, `${k} p50`).toBeLessThan(BUDGET[k].p50);
      expect.soft(row[k].p95, `${k} p95`).toBeLessThan(BUDGET[k].p95);
    }
    expect.soft(row.jsKb, "JavaScript KB").toBeLessThan(JS_KB);
  });
}
