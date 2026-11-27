import { describe, expect, it, vi } from "vitest";
import type { Db } from "./client.js";
import { SupabaseUpdateStore } from "./updateStore.js";

function fakeDb(result: { data: unknown[] | null; error: { message: string } | null }) {
  const select = vi.fn().mockResolvedValue(result);
  const upsert = vi.fn().mockReturnValue({ select });
  const from = vi.fn().mockReturnValue({ upsert });
  return { db: { from } as unknown as Db, from, upsert };
}

describe("SupabaseUpdateStore", () => {
  it("returns true when the row was inserted", async () => {
    const { db, from, upsert } = fakeDb({ data: [{ update_id: 7 }], error: null });
    expect(await new SupabaseUpdateStore(db).claim(7)).toBe(true);
    expect(from).toHaveBeenCalledWith("processed_updates");
    expect(upsert).toHaveBeenCalledWith(
      { update_id: 7 },
      { onConflict: "update_id", ignoreDuplicates: true },
    );
  });

  it("returns false when the id already existed", async () => {
    const { db } = fakeDb({ data: [], error: null });
    expect(await new SupabaseUpdateStore(db).claim(7)).toBe(false);
  });

  it("throws on database errors", async () => {
    const { db } = fakeDb({ data: null, error: { message: "boom" } });
    await expect(new SupabaseUpdateStore(db).claim(7)).rejects.toThrow("boom");
  });
});
