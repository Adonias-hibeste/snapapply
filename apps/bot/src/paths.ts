import { fileURLToPath } from "node:url";

// This file sits one level below the package root both as src/paths.ts and as dist/paths.js, so
// files are found the same way whether the process starts from the repo root or from apps/bot.
export const PACKAGE_ROOT = fileURLToPath(new URL("..", import.meta.url));
