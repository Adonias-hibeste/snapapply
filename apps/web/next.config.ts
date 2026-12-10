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

const config: NextConfig = {
  // The design system ships TypeScript source.
  transpilePackages: ["@applyvue/ui", "@applyvue/core", "@applyvue/db"],
  poweredByHeader: false,
  // CV uploads go through a server action; the default limit is 1 MB, CVs may be up to 5 MB.
  experimental: { serverActions: { bodySizeLimit: "6mb" } },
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
    return Promise.resolve([{ source: "/:path*", headers: securityHeaders }]);
  },
};

export default config;
