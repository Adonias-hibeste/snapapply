import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Unit tests for pure helpers. Workspace packages resolve to their TypeScript source.
export default defineConfig({
  resolve: {
    conditions: ["@applyvue/source", "import", "node", "default"],
    alias: { "@": fileURLToPath(new URL(".", import.meta.url)) },
  },
  ssr: { resolve: { conditions: ["@applyvue/source", "import", "node", "default"] } },
  test: { include: ["lib/**/*.test.ts"], environment: "node" },
});
