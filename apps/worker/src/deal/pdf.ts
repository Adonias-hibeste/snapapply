/**
 * The signed PDF (M5 step 11, D74): pages of HTML printed by headless Chromium and joined into
 * one file. The HTML comes from our own renderer and has no scripts or outside resources; on top
 * of that, scripts are off and every network request is refused, so printing can't reach out.
 */
import puppeteer from "puppeteer-core";
import { PDFDocument } from "pdf-lib";

export interface PdfMeta {
  title: string;
  /** When both signed; used as the PDF's dates so they say when it was agreed. */
  date: Date;
}

export interface PdfRenderer {
  /** Each HTML page in order, starting on a new sheet, as one PDF. */
  render(pages: string[], meta: PdfMeta): Promise<Uint8Array>;
}

/** Joins PDFs into one, with the title and dates set. */
export async function joinPdfs(parts: Uint8Array[], meta: PdfMeta): Promise<Uint8Array> {
  // Without this, pdf-lib writes its own name and today's date over ours when saving.
  const out = await PDFDocument.create({ updateMetadata: false });
  for (const part of parts) {
    const doc = await PDFDocument.load(part);
    const pages = await out.copyPages(doc, doc.getPageIndices());
    for (const p of pages) out.addPage(p);
  }
  out.setTitle(meta.title);
  out.setCreator("Applyvue");
  out.setProducer("Applyvue");
  out.setCreationDate(meta.date);
  out.setModificationDate(meta.date);
  return out.save();
}

/**
 * A renderer using the Chromium or Chrome at `executablePath`. It starts a browser per PDF and
 * closes it after, so memory is only used while printing (the free host has 512 MB).
 */
export function chromiumRenderer(executablePath: string): PdfRenderer {
  return {
    async render(pages, meta) {
      const browser = await puppeteer.launch({
        executablePath,
        headless: true,
        args: [
          "--disable-gpu",
          "--disable-dev-shm-usage",
          "--disable-extensions",
          "--no-first-run",
          // Containers often run as root, where Chromium's sandbox can't start.
          ...(process.getuid?.() === 0 ? ["--no-sandbox"] : []),
        ],
      });
      try {
        const parts: Uint8Array[] = [];
        for (const html of pages) {
          const page = await browser.newPage();
          await page.setJavaScriptEnabled(false);
          await page.setRequestInterception(true);
          page.on("request", (req) => {
            const url = req.url();
            if (url === "about:blank" || url.startsWith("data:")) void req.continue();
            else void req.abort();
          });
          await page.setContent(html, { waitUntil: "load", timeout: 30_000 });
          parts.push(
            await page.pdf({
              format: "A4",
              printBackground: true,
              margin: { top: "12mm", bottom: "12mm", left: "0", right: "0" },
              timeout: 60_000,
            }),
          );
          await page.close();
        }
        return await joinPdfs(parts, meta);
      } finally {
        await browser.close();
      }
    },
  };
}

/** Chrome where it usually is on this machine, for local runs; null if not found. */
export function localChrome(exists: (path: string) => boolean): string | null {
  const candidates = [
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/usr/bin/google-chrome",
  ];
  return candidates.find(exists) ?? null;
}
