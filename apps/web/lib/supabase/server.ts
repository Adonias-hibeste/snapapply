import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies, headers } from "next/headers";
import type { Database } from "@applyvue/db/v1/database.types";
import { env } from "../env";

// Session cookies are httpOnly: only server code ever talks to Supabase Auth, so scripts on the
// page (including injected ones) cannot read the session.
export const cookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
};

export async function supabaseServer() {
  const [store, incoming] = await Promise.all([cookies(), headers()]);
  // Auth runs from this server, so pass on the visitor's browser and address; otherwise the
  // "where you're signed in" list shows this server for every session.
  const forwarded: Record<string, string> = {};
  const ua = incoming.get("user-agent");
  const ip = incoming.get("x-forwarded-for")?.split(",")[0]?.trim();
  if (ua) forwarded["user-agent"] = ua;
  if (ip) forwarded["x-forwarded-for"] = ip;
  return createServerClient<Database>(env.supabaseUrl(), env.supabasePublishableKey(), {
    global: { headers: forwarded },
    cookieOptions,
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          for (const { name, value, options } of list) {
            store.set(name, value, { ...options, ...cookieOptions });
          }
        } catch {
          // Server components cannot set cookies; the proxy refreshes the session instead.
        }
      },
    },
  });
}
