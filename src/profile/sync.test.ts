import { describe, expect, it } from "vitest";
import { contentHash, type DocName, type RemoteDoc } from "./docs.js";
import { pull, push, type LocalDocs, type SyncTarget } from "./sync.js";

function setup(files: Partial<Record<DocName, string>>) {
  const local = new Map(Object.entries(files) as [DocName, string][]);
  const remote = new Map<DocName, RemoteDoc>();
  const disk: LocalDocs = {
    read: (n) => Promise.resolve(local.get(n) ?? ""),
    write: (n, c) => Promise.resolve(void local.set(n, c)),
  };
  const target: SyncTarget = {
    remote: (n) => Promise.resolve(remote.get(n) ?? null),
    sync: (n, content) =>
      Promise.resolve(void remote.set(n, { content, syncedHash: contentHash(content) })),
  };
  // What /addsample does on the server.
  const botEdits = (n: DocName, content: string) => {
    remote.set(n, { content, syncedHash: remote.get(n)?.syncedHash ?? "" });
  };
  return { local, remote, disk, target, botEdits };
}

describe("profile sync", () => {
  it("pushes new and changed files, skipping missing ones", async () => {
    const ctx = setup({ me: "a", style: "s" });
    expect(await push(ctx.disk, ctx.target, false)).toMatchObject({
      me: "updated",
      style: "updated",
      proofs: "missing",
    });
    expect(await push(ctx.disk, ctx.target, false)).toMatchObject({ me: "unchanged" });
    ctx.local.set("me", "b");
    expect(await push(ctx.disk, ctx.target, false)).toMatchObject({ me: "updated" });
  });

  it("refuses to overwrite what the bot added, until pulled or forced", async () => {
    const ctx = setup({ style: "rules" });
    await push(ctx.disk, ctx.target, false);
    ctx.botEdits("style", "rules + sample");
    expect(await push(ctx.disk, ctx.target, false)).toMatchObject({ style: "conflict" });
    expect(ctx.remote.get("style")?.content).toBe("rules + sample");

    expect(await pull(ctx.disk, ctx.target)).toMatchObject({ style: "updated" });
    expect(ctx.local.get("style")).toBe("rules + sample");
    expect(await push(ctx.disk, ctx.target, false)).toMatchObject({ style: "unchanged" });
  });

  it("overwrites when forced", async () => {
    const ctx = setup({ style: "local" });
    await push(ctx.disk, ctx.target, false);
    ctx.botEdits("style", "remote");
    expect(await push(ctx.disk, ctx.target, true)).toMatchObject({ style: "updated" });
  });
});
