import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { handlePaddleWebhook } from "./webhook";

const secret = "pdl_ntfset_test";
const now = 1_797_000_000_000;
const signed = (body: string, key = secret) => {
  const ts = String(now / 1000);
  return `ts=${ts};h1=${createHmac("sha256", key).update(`${ts}:${body}`).digest("hex")}`;
};
const event = (type: string, data: unknown) =>
  JSON.stringify({
    event_id: "evt_01",
    event_type: type,
    occurred_at: "2026-12-12T10:00:00Z",
    data,
  });
const sub = {
  id: "sub_01",
  status: "active",
  customer_id: "ctm_01",
  updated_at: "2026-12-12T10:00:00Z",
  custom_data: { workspace_id: "aaaaaaaa-0000-4000-8000-000000000051" },
  items: [{ price: { id: "pri_01" } }],
};
const deps = () => ({
  secret,
  now,
  save: vi.fn(() => Promise.resolve("saved")),
  record: vi.fn(() => Promise.resolve(true)),
});

describe("handlePaddleWebhook", () => {
  it("saves a signed subscription event, then records it", async () => {
    const d = deps();
    const body = event("subscription.updated", sub);
    expect(await handlePaddleWebhook(body, signed(body), d)).toBe(200);
    expect(d.save).toHaveBeenCalledWith(expect.objectContaining({ subscriptionId: "sub_01" }));
    expect(d.record).toHaveBeenCalledWith("evt_01", "subscription.updated", "2026-12-12T10:00:00Z");
  });

  it("refuses unsigned or forged deliveries without touching anything", async () => {
    const d = deps();
    const body = event("subscription.updated", sub);
    expect(await handlePaddleWebhook(body, null, d)).toBe(401);
    expect(await handlePaddleWebhook(body, signed(body, "wrong"), d)).toBe(401);
    expect(d.save).not.toHaveBeenCalled();
    expect(d.record).not.toHaveBeenCalled();
  });

  it("acknowledges other events without saving", async () => {
    const d = deps();
    const body = event("transaction.completed", { id: "txn_01" });
    expect(await handlePaddleWebhook(body, signed(body), d)).toBe(200);
    expect(d.save).not.toHaveBeenCalled();
    expect(d.record).toHaveBeenCalled();
  });

  it("does not record an event whose save failed, so Paddle retries it", async () => {
    const d = deps();
    d.save.mockRejectedValueOnce(new Error("db down"));
    const body = event("subscription.updated", sub);
    await expect(handlePaddleWebhook(body, signed(body), d)).rejects.toThrow("db down");
    expect(d.record).not.toHaveBeenCalled();
  });

  it("rejects a signed body that isn't an event", async () => {
    expect(await handlePaddleWebhook("{}", signed("{}"), deps())).toBe(400);
  });
});
