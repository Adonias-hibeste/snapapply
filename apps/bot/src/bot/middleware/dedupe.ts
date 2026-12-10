import type { UpdateStore } from "@applyvue/core/updates";
import type { MiddlewareFn } from "grammy";

export type { UpdateStore };

export class MemoryUpdateStore implements UpdateStore {
  private readonly seen = new Set<number>();

  constructor(private readonly capacity = 1000) {}

  claim(updateId: number): Promise<boolean> {
    if (this.seen.has(updateId)) return Promise.resolve(false);
    this.seen.add(updateId);
    if (this.seen.size > this.capacity) {
      const oldest = this.seen.values().next().value;
      if (oldest !== undefined) this.seen.delete(oldest);
    }
    return Promise.resolve(true);
  }
}

export function dedupe(store: UpdateStore): MiddlewareFn {
  return async (ctx, next) => {
    if (!(await store.claim(ctx.update.update_id))) return;
    await next();
  };
}
