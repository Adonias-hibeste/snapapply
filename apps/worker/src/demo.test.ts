import { describe, expect, it, vi } from "vitest";
import type { AiProvider } from "@applyvue/ai/provider";
import type { Mailer } from "@applyvue/core/mail";
import { demoSafeMailer, demoSafeProvider, forWorkspace, inDemo } from "./demo.js";

const dbWith = (isDemo: boolean | null) => ({
  query: vi.fn(() => Promise.resolve(isDemo === null ? [] : [{ is_demo: isDemo }])) as never,
});

const liveCall = vi.fn(() => Promise.reject(new Error("live model called")));
const live: AiProvider = { generateStructured: liveCall };
const request = {
  model: "m",
  system: "s",
  user: "Hiring a Flutter developer at Northwind\n- Firebase",
  schema: {} as never,
  schemaName: "job",
} as never;

describe("demo scope", () => {
  it("is off outside a job and for real workspaces", async () => {
    expect(inDemo()).toBe(false);
    await forWorkspace(dbWith(false), "job", "id", () => {
      expect(inDemo()).toBe(false);
      return Promise.resolve();
    });
    await forWorkspace(dbWith(null), "job", "id", () => {
      expect(inDemo()).toBe(false);
      return Promise.resolve();
    });
  });

  it("sends demo AI calls to the free stand-in, never the live model", async () => {
    const provider = demoSafeProvider(live);
    await forWorkspace(dbWith(true), "job", "id", async () => {
      await provider.generateStructured(request).catch(() => undefined);
    });
    expect(liveCall).not.toHaveBeenCalled();
    await expect(
      forWorkspace(dbWith(false), "job", "id", () => provider.generateStructured(request)),
    ).rejects.toThrow("live model called");
  });

  it("drops demo email and sends the rest", async () => {
    const send = vi.fn(() => Promise.resolve({ id: "sent" }));
    const mailer = demoSafeMailer({ provider: "mailpit", send } satisfies Mailer);
    if (!mailer) throw new Error("no mailer");
    const mail = { fromName: "", to: "a@example.test", subject: "s", text: "t", html: "t" };
    const inDemoJob = await forWorkspace(dbWith(true), "dealSend", "id", () =>
      mailer.send(mail as never),
    );
    expect(inDemoJob.id).toBe("demo-not-sent");
    expect(send).not.toHaveBeenCalled();
    await forWorkspace(dbWith(false), "dealSend", "id", () => mailer.send(mail as never));
    expect(send).toHaveBeenCalledTimes(1);
    expect(demoSafeMailer(undefined)).toBeUndefined();
  });
});
