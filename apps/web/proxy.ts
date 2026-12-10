import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import type { Database } from "@applyvue/db/v1/database.types";
import { contentSecurityPolicy } from "./lib/csp";

// Every page: a fresh nonce and the Content Security Policy built on it. Next.js reads the
// nonce from the request's policy header and puts it on its scripts.
// App pages: also refreshes the Supabase session and writes the new cookies onto the response.
// Server components can read cookies but not set them, so without this the session would
// expire after an hour. Page-level checks (requireUser) still decide who sees what.
export async function proxy(request: NextRequest) {
  const url = process.env.SUPABASE_V1_URL;
  const key = process.env.SUPABASE_V1_PUBLISHABLE_KEY;
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const csp = contentSecurityPolicy(nonce, url, process.env.NODE_ENV === "development");
  request.headers.set("content-security-policy", csp);
  const withCsp = (res: NextResponse) => {
    res.headers.set("content-security-policy", csp);
    return res;
  };

  let response = NextResponse.next({ request });
  const path = request.nextUrl.pathname;
  const app = path === "/mfa" || path === "/app" || path.startsWith("/app/");
  if (!app || !url || !key) return withCsp(response);

  const supabase = createServerClient<Database>(url, key, {
    cookieOptions: {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
    },
    global: { headers: { "user-agent": request.headers.get("user-agent") ?? "" } },
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        for (const { name, value } of list) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of list) response.cookies.set(name, value, options);
      },
    },
  });
  // getUser() validates the token with Supabase Auth and refreshes it when needed.
  await supabase.auth.getUser();
  return withCsp(response);
}

export const config = {
  // Pages only: not static files, images, or link prefetches (they carry no scripts to run).
  matcher: [
    {
      source:
        "/((?!_next/static|_next/image|favicon.ico|icon|apple-icon|.*\\.(?:png|jpg|svg|webp|ico|txt|xml)$).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
