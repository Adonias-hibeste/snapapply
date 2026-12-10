import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import type { Database } from "@applyvue/db/v1/database.types";

// Refreshes the Supabase session on every app request and writes the new cookies onto the
// response. Server components can read cookies but not set them, so without this the session
// would expire after an hour. Page-level checks (requireUser) still decide who sees what.
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const url = process.env.SUPABASE_V1_URL;
  const key = process.env.SUPABASE_V1_PUBLISHABLE_KEY;
  if (!url || !key) return response;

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
  return response;
}

export const config = {
  matcher: ["/app/:path*", "/mfa"],
};
