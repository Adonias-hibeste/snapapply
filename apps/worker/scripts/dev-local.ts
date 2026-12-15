// Runs the worker against the local v1 stack (`pnpm db:v1:start`), for testing the web app on
// this machine. Reminders are printed instead of sent to Telegram. Jobs are read by a free
// stand-in unless --live is passed, which uses OpenRouter (costs money) with OPENROUTER_API_KEY.
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import pino from "pino";
import { OpenRouterProvider } from "@applyvue/ai/openrouter";
import { createMailer } from "@applyvue/core/mail";
import { standInProvider } from "../src/capture/standIn.js";
import { createV1Db } from "@applyvue/db/v1/client";
import { resetDemo } from "@applyvue/db/v1/demo";
import { storageDownloader } from "../src/sources/files.js";
import { startWorker } from "../src/worker.js";
import { storageClient } from "../src/export/storage.js";
import { chromiumRenderer, localChrome } from "../src/deal/pdf.js";

const logger = pino({
  level: "info",
  transport: { target: "pino/file", options: { destination: 1 } },
});
const live = process.argv.includes("--live");

// The local stack's addresses and keys; they exist only on this machine.
const workdir = fileURLToPath(new URL("../../../packages/db/v1", import.meta.url));
const status = execFileSync(
  "pnpm",
  ["exec", "supabase", "status", "-o", "env", "--workdir", workdir],
  {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  },
);
const value = (key: string) => {
  const line = status.split("\n").find((l) => l.startsWith(`${key}=`));
  return line?.slice(key.length + 1).replace(/^"|"$/g, "") ?? "";
};
const apiUrl = value("API_URL");
const dbUrl = value("DB_URL");
const secretKey = value("SECRET_KEY") || value("SERVICE_ROLE_KEY");
if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(apiUrl) || !dbUrl.includes("127.0.0.1")) {
  throw new Error("The local v1 stack is not running: start it with pnpm db:v1:start.");
}

const apiKey = process.env.OPENROUTER_API_KEY;
if (live && !apiKey) throw new Error("--live needs OPENROUTER_API_KEY in .env");
const provider = live && apiKey ? new OpenRouterProvider({ apiKey }) : standInProvider;
const model = process.env.MODEL_EXTRACT ?? "deepseek/deepseek-v4.1-flash";

const chrome = process.env.CHROMIUM_PATH ?? localChrome(existsSync);

const worker = await startWorker({
  connectionString: dbUrl,
  logger,
  appUrl: "http://localhost:3100",
  // Email reminders land in the local Mailpit.
  mailer: createMailer({
    live: false,
    resendKey: "",
    from: "reminders@applyvue.test",
    mailpitUrl: value("MAILPIT_URL"),
  }),
  notify: (message) => {
    logger.info(
      { chat: message.chatId, chars: message.text.length },
      "reminder (not sent locally)",
    );
    return Promise.resolve();
  },
  exports: { files: storageClient(apiUrl, secretKey) },
  captures: {
    provider,
    model,
    downloadFile: storageDownloader(apiUrl, secretKey, "captures", 8 * 1024 * 1024),
  },
  fit: { provider, model },
  drafts: {
    provider,
    draftModel: process.env.MODEL_DRAFT ?? model,
    checkModel: process.env.MODEL_CHECK ?? model,
  },
  voice: { provider, model },
  // The public demo, rebuilt every hour when the web app has it on (DEMO_MODE=on in .env).
  ...(process.env.DEMO_MODE === "on" && {
    resetDemo: () => resetDemo(createV1Db(apiUrl, secretKey)),
  }),
  // Signed PDFs with the Chrome on this machine, if there is one.
  ...(chrome && { pdfRenderer: chromiumRenderer(chrome) }),
});
logger.info(
  { reader: live ? model : "stand-in", pdf: chrome ? "chrome" : "off" },
  "local worker running; Ctrl+C to stop",
);

const stop = () => {
  void worker.stop().then(() => process.exit(0));
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
