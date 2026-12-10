import { NextResponse, type NextRequest } from "next/server";
import { safeNext } from "@/lib/auth/session";
import { supabaseServer } from "@/lib/supabase/server";

// Magic links and Google both come back here with a one-time code, exchanged for a session
// cookie on the server (PKCE: the code only works in the browser that asked for it).
export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const next = safeNext(url.searchParams.get("next"));
  if (code) {
    const supabase = await supabaseServer();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL(next, url.origin));
  }
  return NextResponse.redirect(new URL("/sign-in?error=link", url.origin));
}
