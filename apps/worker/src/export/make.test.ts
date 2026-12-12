import { describe, expect, it, vi } from "vitest";
import type { Db } from "../followups.js";
import { expireExports } from "./make.js";

function fakeDb(expired: { id: string; storage_path: string }[]) {
  const calls: { sql: string; params?: unknown[] }[] = [];
  const db: Db = {
    query: <T>(sql: string, params?: unknown[]) => {
      calls.push({ sql, ...(params ? { params } : {}) });
      return Promise.resolve((sql.includes("expires_at < now()") ? expired : []) as T[]);
    },
    transaction: (run) => run(db),
  };
  return { db, calls };
}
const files = () => ({
  download: vi.fn(),
  upload: vi.fn(),
  remove: vi.fn(() => Promise.resolve()),
});

describe("expireExports", () => {
  it("deletes expired archives, then marks them expired", async () => {
    const { db, calls } = fakeDb([{ id: "e1", storage_path: "ws/e1.zip" }]);
    const store = files();
    expect(await expireExports(db, store)).toBe(1);
    expect(store.remove).toHaveBeenCalledWith("exports", ["ws/e1.zip"]);
    expect(calls.at(-1)?.sql).toContain("status = 'expired'");
    expect(calls.at(-1)?.params).toEqual([["e1"]]);
  });

  it("does nothing to storage when none expired, but still clears stuck exports", async () => {
    const { db, calls } = fakeDb([]);
    const store = files();
    expect(await expireExports(db, store)).toBe(0);
    expect(store.remove).not.toHaveBeenCalled();
    expect(calls[0]?.sql).toContain("status = 'making'");
  });
});
