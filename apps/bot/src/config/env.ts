import { isAbsolute, join } from "node:path";
import { z } from "zod";
import { PACKAGE_ROOT } from "../paths.js";

const optionalString = z
  .string()
  .trim()
  .transform((value) => (value === "" ? undefined : value))
  .optional();

export const DEFAULT_EXTRACT_MODEL = "deepseek/deepseek-v4.1-flash";

export const DEFAULT_DRAFT_MODEL = "deepseek/deepseek-v4.1-flash";

const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace"]).default("info"),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),

    TELEGRAM_BOT_TOKEN: z.string().regex(/^\d+:[\w-]{30,}$/, "must look like 123456:ABC..."),
    OWNER_TELEGRAM_ID: z.coerce.number().int().positive(),
    TELEGRAM_WEBHOOK_SECRET: optionalString.pipe(
      z
        .string()
        .regex(/^[A-Za-z0-9_-]{32,256}$/, "32-256 chars of A-Z, a-z, 0-9, _ or -")
        .optional(),
    ),
    PUBLIC_URL: optionalString.pipe(z.url({ protocol: /^https$/ }).optional()),

    OPENROUTER_API_KEY: z.string().trim().min(20, "required"),
    MODEL_EXTRACT: optionalString.transform((v) => v ?? DEFAULT_EXTRACT_MODEL),

    MODEL_DRAFT: optionalString.transform((v) => v ?? DEFAULT_DRAFT_MODEL),
    MODEL_CHECK: optionalString.transform((v) => v ?? DEFAULT_DRAFT_MODEL),
    PROFILE_SOURCE: optionalString.pipe(z.enum(["files", "database"]).optional()),
    RENDER_EXTERNAL_URL: optionalString,
    // Relative paths count from the bot package, wherever the process was started.
    PROFILE_DIR: optionalString.transform((v) => {
      const dir = v ?? "profile";
      return isAbsolute(dir) ? dir : join(PACKAGE_ROOT, dir);
    }),

    SUPABASE_URL: optionalString.pipe(z.url().optional()),
    SUPABASE_SERVICE_ROLE_KEY: optionalString,

    // v1 project: used only to link Telegram chats to web accounts until the cut-over.
    SUPABASE_V1_URL: optionalString.pipe(z.url().optional()),
    SUPABASE_V1_SECRET_KEY: optionalString,
    // Direct Postgres connection for the background worker (pg-boss). Unset: no worker runs.
    SUPABASE_V1_DB_URL: optionalString,
    // Web app origin, for "Open" buttons in reminders. Telegram only accepts https links.
    APPLYVUE_WEB_URL: optionalString.pipe(z.url().optional()),
    // Email reminders from the v1 worker; off unless both are set.
    RESEND_API_KEY: optionalString,
    MAIL_FROM: optionalString.pipe(z.email().optional()),
    // Chromium or Chrome for signed PDFs (M5 step 11); without it signed copies go as HTML.
    CHROMIUM_PATH: optionalString,
    /** "on" rebuilds the public demo every hour (D88); the web app needs the same setting. */
    DEMO_MODE: z.enum(["on", "off"]).default("off"),
  })
  .superRefine((env, ctx) => {
    const supabaseVars = [env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY];
    if (supabaseVars.some(Boolean) && !supabaseVars.every(Boolean)) {
      ctx.addIssue({
        code: "custom",
        path: ["SUPABASE_SERVICE_ROLE_KEY"],
        message: "set both SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY, or neither",
      });
    }

    if (env.NODE_ENV !== "production") return;
    if (!env.PUBLIC_URL && !env.RENDER_EXTERNAL_URL) {
      ctx.addIssue({ code: "custom", path: ["PUBLIC_URL"], message: "required in production" });
    }
    const requiredInProduction = [
      "TELEGRAM_WEBHOOK_SECRET",
      "SUPABASE_URL",
      "SUPABASE_SERVICE_ROLE_KEY",
    ] as const;
    for (const key of requiredInProduction) {
      if (!env[key]) {
        ctx.addIssue({ code: "custom", path: [key], message: "required in production" });
      }
    }
  });

export type Env = z.infer<typeof envSchema>;

export class EnvError extends Error {
  constructor(readonly issues: string[]) {
    super(`Invalid environment:\n${issues.map((issue) => `  - ${issue}`).join("\n")}`);
    this.name = "EnvError";
  }
}

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    throw new EnvError(
      result.error.issues.map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`),
    );
  }
  return result.data;
}
