import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import type { NextConfig } from "next";

// Next loads apps/web/.env.local itself (local Supabase for development). The repository's root
// .env fills in anything still missing; a variable that is already set is never overwritten.
const rootEnv = new URL("../../.env", import.meta.url);
if (existsSync(rootEnv)) {
  for (const [key, value] of Object.entries(parseEnv(readFileSync(rootEnv, "utf8")))) {
    process.env[key] ??= value;
  }
}

const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
];

const clientPageHeaders = [
  { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" },
  { key: "Referrer-Policy", value: "no-referrer" },
  { key: "Cache-Control", value: "private, no-store" },
];

const config: NextConfig = {
  // The design system ships TypeScript source.
  transpilePackages: [
    "@applyvue/ui",
    "@applyvue/core",
    "@applyvue/db",
    "@applyvue/ai",
    "@applyvue/editor",
  ],
  poweredByHeader: false,
  // Dev only: client pages (/p, /d) can be opened on 127.0.0.1, where the localhost sign-in
  // cookie isn't sent, to see them as a signed-out client does.
  allowedDevOrigins: ["127.0.0.1"],
  // Screenshots and project images are shrunk in the browser to 4 MB in total, so a request
  // stays under the host's 4.5 MB cap. CVs go straight to storage and never pass through here.
  experimental: { serverActions: { bodySizeLimit: "4.5mb" } },
  // Shared packages are NodeNext TypeScript: their imports say "./facts.js" for "./facts.ts".
  // Turbopack cannot map that, so the app builds with webpack, which can.
  webpack(webpackConfig: { resolve: { extensionAlias?: Record<string, string[]> } }) {
    webpackConfig.resolve.extensionAlias = {
      ".js": [".ts", ".tsx", ".js"],
      ".mjs": [".mts", ".mjs"],
    };
    return webpackConfig;
  },
  headers() {
    return Promise.resolve([
      { source: "/:path*", headers: securityHeaders },
      // Proof and deal pages: never indexed or cached, and the token never leaks in a Referer
      // header when a client opens a link. Later entries win for the same header.
      ...["/p/:path*", "/d/:path*"].map((source) => ({ source, headers: clientPageHeaders })),
    ]);
  },
};

export default config;
