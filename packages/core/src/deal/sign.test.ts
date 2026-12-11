import { describe, expect, it } from "vitest";
import { budgetTemplate } from "./document.js";
import {
  dueOnSigning,
  payLines,
  certificateHtml,
  drawingSvg,
  signedPacket,
  strokesToPath,
  utc,
  withAddons,
  type SignedRecord,
} from "./sign.js";
import { check } from "./checker.js";
import { format } from "./money.js";
import { testDeal } from "./testDeal.js";

const ids = () => {
  let n = 0;
  return () => `b${String(n++)}`;
};

describe("signedPacket", () => {
  const input = (addons: string[]) => ({
    deal: testDeal(),
    addons,
    documents: [{ kind: "budget" as const, content: budgetTemplate(ids()) }],
    theme: "plain" as const,
    title: "Booking app <v2>",
  });

  it("is the same text every time for the same version and add-ons", () => {
    expect(signedPacket(input(["a1"]))).toBe(signedPacket(input(["a1"])));
  });

  it("counts only the add-ons the client picked", () => {
    const withPush = signedPacket(input(["a1"]));
    const without = signedPacket(input([]));
    expect(withPush).not.toBe(without);
    expect(withAddons(testDeal(), []).items.find((i) => i.id === "a1")?.selected).toBe(false);
    expect(withAddons(testDeal(), ["a1"]).items.find((i) => i.id === "a1")?.selected).toBe(true);
  });

  it("escapes the title and has no scripts", () => {
    const html = signedPacket(input([]));
    expect(html).toContain("Booking app &#60;v2&#62;");
    expect(html).not.toMatch(/<script/i);
  });
});

describe("drawn signatures", () => {
  it("turns strokes into a clamped path of whole numbers", () => {
    expect(
      strokesToPath([
        [
          [10.4, 20.6],
          [10.4, 20.6],
          [700, -5],
        ],
        [[5, 5]],
      ]),
    ).toBe("M 10 21 L 600 0 M 5 5 L 6 5");
  });

  it("gives null for nothing drawn", () => {
    expect(strokesToPath([])).toBeNull();
    expect(strokesToPath([[]])).toBeNull();
  });

  it("draws only a checked path", () => {
    expect(drawingSvg("M 1 2 L 3 4")).toContain('d="M 1 2 L 3 4"');
    expect(drawingSvg('M 1 2" onload="x')).toBe("");
  });
});

describe("certificateHtml", () => {
  const record: SignedRecord = {
    title: "Booking app for <Acme>",
    version: 3,
    sha256: "ab".repeat(32),
    frozenAt: "2026-12-11T10:00:00.000Z",
    completedAt: "2026-12-11T11:00:00.000Z",
    signatures: [
      {
        party: "client",
        name: "Mara <Ortiz>",
        email: "mara@acme.test",
        method: "typed",
        drawing: null,
        consent: "I agree",
        signedAt: "2026-12-11T10:00:00.000Z",
        ip: "203.0.113.9",
        userAgent: "Firefox",
        codeVerifiedAt: "2026-12-11T10:00:00.000Z",
      },
      {
        party: "freelancer",
        name: "Ada Lane",
        email: "ada@example.test",
        method: "drawn",
        drawing: "M 1 1 L 9 9",
        consent: "I agree",
        signedAt: "2026-12-11T11:00:00.000Z",
        ip: null,
        userAgent: null,
        codeVerifiedAt: null,
      },
    ],
    codes: [{ email: "mara@acme.test", sentAt: "2026-12-11T09:58:00.000Z", usedAt: null }],
  };

  it("lists the hash, both signatures and the record in time order", () => {
    const html = certificateHtml(record);
    expect(html).toContain("ab".repeat(32));
    expect(html).toContain("Mara &#60;Ortiz&#62;");
    expect(html).toContain("Code sent to this email");
    expect(html).toContain("Signed in to their Applyvue account");
    expect(html).toContain('d="M 1 1 L 9 9"');
    expect(html.indexOf("Signing code sent")).toBeLessThan(html.indexOf("frozen at the first"));
    expect(html).toContain("Signed by both on 2026-12-11 11:00:00 UTC");
    expect(html).not.toMatch(/<script/i);
  });

  it("writes times in UTC", () => {
    expect(utc("2026-12-11T10:00:00.000+02:00")).toBe("2026-12-11 08:00:00 UTC");
  });
});

describe("dueOnSigning", () => {
  it("is the payment on signing, following the add-ons picked", () => {
    const deal = testDeal();
    const due = dueOnSigning(deal);
    expect(due).toEqual({ amount: check(deal).payments[0]?.amount.amount, currency: "USD" });
    expect(dueOnSigning({ ...deal, schedule: deal.schedule.slice(1) }).amount).toBe(0n);
  });
});

describe("payLines", () => {
  it("tells the client what is due and how to pay, line by line", () => {
    const deal = { ...testDeal(), payment: { instructions: "Bank transfer\nRef: ACME-1" } };
    const lines = payLines(deal, "Ada");
    expect(lines[1]).toBe(`The deposit of ${format(dueOnSigning(deal))} is due now.`);
    expect(lines.slice(2)).toEqual(["How to pay:", "Bank transfer", "Ref: ACME-1"]);
    expect(payLines({ ...deal, payment: { instructions: " " } }, "Ada").at(-1)).toBe(
      "Ada will tell you how to pay.",
    );
    expect(payLines({ ...deal, schedule: deal.schedule.slice(1) }, "Ada")).toEqual([]);
  });
});
