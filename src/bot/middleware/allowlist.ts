import type { MiddlewareFn } from "grammy";

export function allowlist(ownerId: number): MiddlewareFn {
  return async (ctx, next) => {
    if (ctx.from?.id !== ownerId || ctx.chat?.type !== "private") return;
    await next();
  };
}
