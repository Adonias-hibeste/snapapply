// Cross-site request check for route handlers (M7 step 1, D84). Server actions get Next's own
// Origin check; POST route handlers that use the session cookie call this first.

/** True when the request comes from this site (or a client that sends no Origin at all). */
export function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  // Browsers send Origin on every cross-site POST; its absence means a same-site navigation or a
  // non-browser client, which can't carry the user's cookies cross-site.
  if (!origin) return request.headers.get("sec-fetch-site") !== "cross-site";
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}
