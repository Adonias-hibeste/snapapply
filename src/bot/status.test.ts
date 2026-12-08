import { describe, expect, it, vi } from "vitest";
import type { Reply } from "./intake.js";
import { Status } from "./status.js";

function chat(canEdit = true) {
  const log: string[] = [];
  const reply = vi.fn((text: string) => {
    log.push(`send ${text}`);
    return Promise.resolve(log.length);
  }) as unknown as Reply;
  if (canEdit) {
    reply.edit = vi.fn((id: number, text: string) => {
      log.push(`edit ${id} ${text}`);
      return Promise.resolve();
    });
  }
  return { reply, log };
}

describe("Status", () => {
  it("sends once, then edits the same message", async () => {
    const { reply, log } = chat();
    const status = new Status(reply);
    await status.stage("read");
    await status.stage("write");
    await status.finish("Done");
    expect(log).toEqual([
      "send Reading the job post…",
      "edit 1 Writing in your style…",
      "edit 1 Done",
    ]);
  });

  it("sends new messages when editing is not possible", async () => {
    const { reply, log } = chat(false);
    const status = new Status(reply);
    await status.stage("read");
    await status.finish("Done");
    expect(log).toEqual(["send Reading the job post…", "send Done"]);
  });

  it("falls back to a new message when an edit fails", async () => {
    const { reply, log } = chat();
    reply.edit = () => Promise.reject(new Error("message to edit not found"));
    const status = new Status(reply);
    await status.stage("read");
    await status.finish("Done");
    expect(log).toEqual(["send Reading the job post…", "send Done"]);
  });
});
