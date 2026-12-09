import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { getRequestListener } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import type { IncomingMessage, ServerResponse } from "node:http";
import { createApi, type ApiDeps } from "./api.js";

export const APP_PATH = "/app";

export interface WebDeps extends ApiDeps {
  // Folder with the built companion app. Missing in tests and before the first build.
  appDir: string;
}

export type WebHandler = (req: IncomingMessage, res: ServerResponse) => void;

export function createWeb(deps: WebDeps): { fetch: Hono["fetch"]; handle: WebHandler } {
  const web = new Hono();
  web.use("*", async (c, next) => {
    await next();
    c.header("X-Content-Type-Options", "nosniff");
    c.header("Referrer-Policy", "same-origin");
  });
  web.route("/", createApi(deps));

  const index = join(deps.appDir, "index.html");
  if (existsSync(index)) {
    const html = readFileSync(index, "utf8");
    web.get(APP_PATH, (c) => c.redirect(`${APP_PATH}/`));
    web.use(
      `${APP_PATH}/assets/*`,
      serveStatic({
        root: deps.appDir,
        rewriteRequestPath: (path) => path.slice(APP_PATH.length),
        onFound: (_path, c) => {
          // Built files have a content hash in their name, so they never change.
          c.header("Cache-Control", "public, max-age=31536000, immutable");
        },
      }),
    );
    web.use(
      `${APP_PATH}/*`,
      serveStatic({ root: deps.appDir, rewriteRequestPath: (p) => p.slice(APP_PATH.length) }),
    );
    // Every other app path is a client-side route, so it gets the app's page.
    web.get(`${APP_PATH}/*`, (c) => {
      c.header("Cache-Control", "no-cache");
      return c.html(html);
    });
  }

  const listener = getRequestListener(web.fetch);
  return {
    fetch: web.fetch,
    handle: (req, res) => {
      void listener(req, res);
    },
  };
}

export const isWebPath = (path: string): boolean =>
  path === APP_PATH || path.startsWith(`${APP_PATH}/`) || path.startsWith("/api/");
