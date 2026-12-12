/**
 * The Content Security Policy for a page. Scripts run only with this request's nonce (Next.js
 * adds it to its own scripts), so injected markup cannot run code. Supabase (signed image links,
 * direct CV uploads) and Paddle (the checkout overlay, M6) are the only other origins.
 */
export function contentSecurityPolicy(
  nonce: string,
  supabaseUrl: string | undefined,
  dev: boolean,
) {
  const supabase = supabaseUrl ? new URL(supabaseUrl).origin : "";
  // Paddle.js comes from cdn.paddle.com (allowed by 'strict-dynamic', as our own script adds
  // it), shows its checkout in a frame and calls its own APIs.
  const paddle = "https://*.paddle.com";
  const directives = [
    "default-src 'self'",
    // React needs eval in development only, for its error overlays.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    // Inline styles cannot run code, and Next.js (in development) and some components add
    // <style> tags without a nonce, so styles are not locked down like scripts.
    `style-src 'self' 'unsafe-inline' ${paddle}`,
    `img-src 'self' blob: data: ${supabase} ${paddle}`,
    // Development also needs the hot-reload socket.
    `connect-src 'self' ${supabase} ${paddle}${dev ? " ws: wss:" : ""}`,
    `frame-src ${paddle}`,
    "font-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(dev ? [] : ["upgrade-insecure-requests"]),
  ];
  return directives.map((d) => d.trim()).join("; ");
}
