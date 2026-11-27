import { describe, expect, it } from "vitest";
import { MemoryUpdateStore } from "./dedupe.js";

describe("MemoryUpdateStore", () => {
  it("claims an update id once", async () => {
    const store = new MemoryUpdateStore();
    expect(await store.claim(1)).toBe(true);
    expect(await store.claim(1)).toBe(false);
    expect(await store.claim(2)).toBe(true);
  });

  it("forgets the oldest ids past capacity", async () => {
    const store = new MemoryUpdateStore(2);
    await store.claim(1);
    await store.claim(2);
    await store.claim(3);
    expect(await store.claim(1)).toBe(true);
    expect(await store.claim(3)).toBe(false);
  });
});
