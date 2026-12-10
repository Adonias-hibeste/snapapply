import { defineConfig } from "vitest/config";

// Workspace packages resolve to their TypeScript source in tests, so nothing needs building first.
export default defineConfig({
  resolve: { conditions: ["@applyvue/source", "import", "node", "default"] },
  ssr: { resolve: { conditions: ["@applyvue/source", "import", "node", "default"] } },
  test: { include: ["src/**/*.test.ts", "tests/**/*.test.ts"], environment: "node" },
});
