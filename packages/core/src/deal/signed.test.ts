import { describe, expect, it } from "vitest";
import { parseSigned, signedCopyMails, titleFor } from "./signed.js";
import { testDeal } from "./testDeal.js";

const hash = "a".repeat(64);
const sig = (party: "client" | "freelancer", email: string) => ({
  party,
  name: party === "client" ? "Mara" : "Ada",
  email,
  method: "typed",
  drawing: null,
  consent: "I agree",
  signed_at: "2027-01-02T10:00:00Z",
  ip: null,
  user_agent: null,
  code_verified_at: party === "client" ? "2027-01-02T10:00:00Z" : null,
});
const raw = (extra: Record<string, unknown> = {}) => ({
  send_id: "s1",
  n: 2,
  job_title: "Booking app",
  company: "Acme",
  html: "<p>docs</p>",
  sha256: hash,
  frozen_at: "2027-01-02T10:00:00Z",
  completed_at: "2027-01-02T11:00:00Z",
  signatures: [sig("client", "mara@acme.test"), sig("freelancer", "ada@studio.test")],
  codes: [],
  ...extra,
});

describe("parseSigned", () => {
  it("reads the record, with the PDF once made", () => {
    expect(parseSigned(null)).toBeNull();
    const s = parseSigned(raw({ pdf_status: "ready", pdf_sha256: "b".repeat(64) }));
    expect(s?.record.title).toBe("Booking app for Acme");
    expect(s?.pdfSha256).toBe("b".repeat(64));
    expect(parseSigned(raw())?.pdfStatus).toBeNull();
  });

  it("doesn't repeat the company in the title", () => {
    expect(titleFor("Booking app at Acme", "Acme")).toBe("Booking app at Acme");
    expect(titleFor(null, null)).toBe("Proposal");
  });
});

describe("signedCopyMails", () => {
  const deal = { ...testDeal(), payment: { instructions: "Bank transfer" } };

  it("sends the PDF with its hash, and tells the client how to pay", () => {
    const signed = parseSigned(raw({ pdf_status: "ready", pdf_sha256: "b".repeat(64) }));
    if (!signed) throw new Error("no record");
    const mails = signedCopyMails(signed, deal, "Ada", new Uint8Array([37, 80, 68, 70]));
    expect(mails.map((m) => m.to)).toEqual(["mara@acme.test", "ada@studio.test"]);
    const [client, freelancer] = mails;
    expect(client?.attachments?.map((a) => a.filename)).toEqual(["v2-signed.pdf"]);
    expect(client?.text).toContain(`SHA-256 of the PDF: ${"b".repeat(64)}`);
    expect(client?.text).toContain("Bank transfer");
    expect(client?.fromName).toBe("Ada");
    expect(client?.replyTo).toBe("ada@studio.test");
    expect(freelancer?.text).not.toContain("Bank transfer");
    expect(freelancer?.idempotencyKey).toBe("signed:s1:freelancer");
  });

  it("falls back to the HTML files without a PDF, and sends nothing before both sign", () => {
    const signed = parseSigned(raw());
    if (!signed) throw new Error("no record");
    const [mail] = signedCopyMails(signed, deal, "Ada", null);
    expect(mail?.attachments?.map((a) => a.filename)).toEqual([
      "signed-documents.html",
      "signature-certificate.html",
    ]);
    const open = parseSigned(raw({ completed_at: null }));
    if (!open) throw new Error("no record");
    expect(signedCopyMails(open, deal, "Ada", null)).toEqual([]);
  });
});
