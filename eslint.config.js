import js from "@eslint/js";
import tseslint from "typescript-eslint";

// Module boundaries from docs/ARCHITECTURE.md. Core is pure; libraries never import each other
// sideways, and nothing in packages/ imports an app.
const restrict = (groups, message) => ({
  "no-restricted-imports": ["error", { patterns: [{ group: groups, message }] }],
});
const FRAMEWORKS = [
  "react",
  "react-dom",
  "grammy",
  "grammy/*",
  "hono",
  "hono/*",
  "@hono/*",
  "@supabase/*",
  "pino",
];
const boundaries = [
  {
    files: ["packages/core/**"],
    rules: restrict(
      ["@applyvue/*", ...FRAMEWORKS],
      "core is pure: no workspace packages or frameworks.",
    ),
  },
  {
    files: ["packages/ai/**"],
    rules: restrict(
      ["@applyvue/db/*", "@applyvue/ui/*", "@applyvue/bot/*", ...FRAMEWORKS],
      "ai may import core only.",
    ),
  },
  {
    files: ["packages/db/**"],
    rules: restrict(
      ["@applyvue/ai/*", "@applyvue/ui/*", "@applyvue/bot/*", "react", "grammy", "hono", "@hono/*"],
      "db may import core and its database client only.",
    ),
  },
  {
    files: ["packages/ui/**"],
    rules: restrict(
      ["@applyvue/ai/*", "@applyvue/db/*", "@applyvue/bot/*", "grammy", "hono", "@supabase/*"],
      "ui holds presentation only.",
    ),
  },
];

export default tseslint.config(
  {
    ignores: [
      "**/dist",
      "**/coverage",
      "**/node_modules",
      "**/.turbo",
      "**/supabase/.temp",
      "video",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  {
    languageOptions: {
      parserOptions: {
        projectService: { allowDefaultProject: ["eslint.config.js", "scripts/*.mjs"] },
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      "@typescript-eslint/restrict-template-expressions": ["error", { allowNumber: true }],
      "@typescript-eslint/no-floating-promises": "error",
      "@typescript-eslint/consistent-type-imports": "error",
    },
  },
  ...boundaries,
  {
    files: ["eslint.config.js", "scripts/*.mjs"],
    ...tseslint.configs.disableTypeChecked,
  },
);
