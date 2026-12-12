import { strFromU8, unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { buildArchive } from "./archive.js";

const file = (path: string, size: number) => ({
  path,
  size,
  read: () => Promise.resolve(new Uint8Array(size).fill(7)),
});

describe("buildArchive", () => {
  it("holds the account, every table as JSON, the files and a README", async () => {
    const { zip, skipped } = await buildArchive({
      exportedAt: new Date("2026-12-12T10:00:00Z"),
      account: { email: "a@example.test" },
      tables: { jobs: [{ id: 1, title: "Booking app" }], drafts: [] },
      files: [file("captures/job/shot.png", 10), file("signed-deals/s1.pdf", 20)],
    });
    const out = unzipSync(zip);
    expect(Object.keys(out).sort()).toEqual([
      "README.txt",
      "account.json",
      "data/drafts.json",
      "data/jobs.json",
      "files/captures/job/shot.png",
      "files/signed-deals/s1.pdf",
    ]);
    expect(JSON.parse(strFromU8(out["data/jobs.json"] ?? new Uint8Array()))).toEqual([
      { id: 1, title: "Booking app" },
    ]);
    expect(out["files/signed-deals/s1.pdf"]?.byteLength).toBe(20);
    expect(strFromU8(out["README.txt"] ?? new Uint8Array())).toContain("Tables: 2. Files: 2.");
    expect(skipped).toEqual([]);
  });

  it("leaves out files past the limit, smallest first in, and names them", async () => {
    const { zip, skipped } = await buildArchive(
      {
        exportedAt: new Date(),
        account: {},
        tables: { jobs: [] },
        files: [file("big.png", 900), file("small.png", 100), file("mid.png", 300)],
      },
      1000,
    );
    const out = unzipSync(zip);
    expect(skipped).toEqual(["big.png"]);
    expect(out["files/small.png"]).toBeDefined();
    expect(out["files/mid.png"]).toBeDefined();
    expect(strFromU8(out["README.txt"] ?? new Uint8Array())).toContain("  big.png");
  });
});
