/**
 * The Content Security Policy for a page. Scripts run only with this request's nonce (Next.js
 * adds it to its own scripts), so injected markup cannot run code. Supabase is the only other
 * origin: signed image links and direct CV uploads.
 */
export function contentSecurityPolicy(
  nonce: string,
  supabaseUrl: string | undefined,
  dev: boolean,
) {
  const supabase = supabaseUrl ? new URL(supabaseUrl).origin : "";
  const directives = [
    "default-src 'self'",
    // React needs eval in development only, for its error overlays.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    // Inline styles cannot run code, and Next.js (in development) and some components add
    // <style> tags without a nonce, so styles are not locked down like scripts.
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' blob: data: ${supabase}`,
    // Development also needs the hot-reload socket.
    `connect-src 'self' ${supabase}${dev ? " ws: wss:" : ""}`,
    "font-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(dev ? [] : ["upgrade-insecure-requests"]),
  ];
  return directives.map((d) => d.trim()).join("; ");
}
