import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { joinPdfs, localChrome } from "./pdf.js";

const pdf = async (pages: number) => {
  const d = await PDFDocument.create();
  for (let i = 0; i < pages; i++) d.addPage();
  return d.save();
};

describe("joinPdfs", () => {
  it("joins the parts in order with the title and the signing date", async () => {
    const date = new Date("2027-01-02T11:00:00Z");
    const out = await PDFDocument.load(
      await joinPdfs([await pdf(2), await pdf(1)], { title: "Signed: Booking app", date }),
      // Read it as saved; loading normally stamps pdf-lib's name on it.
      { updateMetadata: false },
    );
    expect(out.getPageCount()).toBe(3);
    expect(out.getTitle()).toBe("Signed: Booking app");
    expect(out.getCreationDate()?.toISOString()).toBe(date.toISOString());
    expect(out.getProducer()).toBe("Applyvue");
  });
});

describe("localChrome", () => {
  it("finds the first browser that exists", () => {
    expect(localChrome((p) => p === "/usr/bin/chromium")).toBe("/usr/bin/chromium");
    expect(localChrome(() => false)).toBeNull();
  });
});
