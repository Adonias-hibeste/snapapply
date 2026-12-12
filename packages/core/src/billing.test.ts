import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { parsePaddleEvent, parsePaddleSubscription, verifyPaddleSignature } from "./billing.js";

const SECRET = "pdl_ntfset_test_secret";
const body = '{"event_id":"evt_01","event_type":"subscription.created"}';
const sign = (ts: number, raw = body, secret = SECRET) =>
  `ts=${String(ts)};h1=${createHmac("sha256", secret)
    .update(`${String(ts)}:${raw}`)
    .digest("hex")}`;
const NOW = 1_797_000_000_000;
const ts = NOW / 1000;

describe("verifyPaddleSignature", () => {
  it("accepts a correct, fresh signature", () => {
    expect(verifyPaddleSignature(sign(ts), body, SECRET, NOW)).toBe(true);
  });
  it("rejects a changed body, the wrong secret, or an old delivery", () => {
    expect(verifyPaddleSignature(sign(ts), body + " ", SECRET, NOW)).toBe(false);
    expect(verifyPaddleSignature(sign(ts, body, "other"), body, SECRET, NOW)).toBe(false);
    expect(verifyPaddleSignature(sign(ts - 120), body, SECRET, NOW)).toBe(false);
  });
  it("rejects missing or malformed headers", () => {
    expect(verifyPaddleSignature(null, body, SECRET, NOW)).toBe(false);
    expect(verifyPaddleSignature(`ts=${String(ts)}`, body, SECRET, NOW)).toBe(false);
    expect(verifyPaddleSignature(`ts=${String(ts)};h1=zz`, body, SECRET, NOW)).toBe(false);
    expect(verifyPaddleSignature(sign(ts), body, "", NOW)).toBe(false);
  });
  it("accepts any of several h1 values while a secret rotates", () => {
    const good = sign(ts).split(";h1=")[1] ?? "";
    const header = `ts=${String(ts)};h1=${"0".repeat(64)};h1=${good}`;
    expect(verifyPaddleSignature(header, body, SECRET, NOW)).toBe(true);
  });
});

const sub = {
  id: "sub_01abc",
  status: "active",
  customer_id: "ctm_01abc",
  updated_at: "2026-12-12T10:00:00Z",
  custom_data: { workspace_id: "aaaaaaaa-0000-4000-8000-000000000051" },
  current_billing_period: { starts_at: "2026-12-12T10:00:00Z", ends_at: "2027-01-12T10:00:00Z" },
  billing_cycle: { interval: "month", frequency: 1 },
  scheduled_change: null,
  items: [{ price: { id: "pri_01abc" }, quantity: 1 }],
};

describe("parsePaddleSubscription", () => {
  it("keeps the fields the plan needs", () => {
    expect(parsePaddleSubscription(sub)).toEqual({
      workspaceId: "aaaaaaaa-0000-4000-8000-000000000051",
      subscriptionId: "sub_01abc",
      customerId: "ctm_01abc",
      status: "active",
      priceId: "pri_01abc",
      interval: "month",
      periodEnd: "2027-01-12T10:00:00Z",
      cancelAt: null,
      updatedAt: "2026-12-12T10:00:00Z",
    });
  });
  it("reads a scheduled cancellation and ignores a bad workspace id", () => {
    const p = parsePaddleSubscription({
      ...sub,
      custom_data: { workspace_id: "not-a-uuid" },
      scheduled_change: { action: "cancel", effective_at: "2027-01-12T10:00:00Z", resume_at: null },
    });
    expect(p?.cancelAt).toBe("2027-01-12T10:00:00Z");
    expect(p?.workspaceId).toBeNull();
  });
  it("returns null for something else", () => {
    expect(parsePaddleSubscription({ id: "txn_01" })).toBeNull();
    expect(parsePaddleSubscription({ ...sub, status: "gone" })).toBeNull();
  });
});

describe("parsePaddleEvent", () => {
  it("reads the envelope or returns null", () => {
    const e = parsePaddleEvent(
      JSON.stringify({
        event_id: "evt_01",
        event_type: "subscription.updated",
        occurred_at: "x",
        data: sub,
      }),
    );
    expect(e?.event_type).toBe("subscription.updated");
    expect(parsePaddleEvent("not json")).toBeNull();
    expect(parsePaddleEvent('{"event_id":"nope"}')).toBeNull();
  });
});
