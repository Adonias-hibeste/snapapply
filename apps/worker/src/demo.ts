// The public demo's safety in the worker (M7 step 5, D88). Each job runs in a scope that knows
// whether its workspace is the demo; there, AI calls go to the free stand-in and email is dropped,
// whatever the worker was started with. Everything else (PDFs, fit scores, drafts) runs as usual.
import { AsyncLocalStorage } from "node:async_hooks";
import type { AiProvider } from "@applyvue/ai/provider";
import type { Mailer } from "@applyvue/core/mail";
import { standInProvider } from "./capture/standIn.js";

type Db = { query<T>(sql: string, params?: unknown[]): Promise<T[]> };

const scope = new AsyncLocalStorage<boolean>();

/** True inside a job for the demo workspace. */
export const inDemo = (): boolean => scope.getStore() === true;

/** How to find the workspace's demo flag from a job's id, per kind of job. */
export const DEMO_LOOKUP = {
  source:
    "select w.is_demo from public.knowledge_sources t join public.workspaces w on w.id = t.workspace_id where t.id = $1",
  job: "select w.is_demo from public.jobs t join public.workspaces w on w.id = t.workspace_id where t.id = $1",
  application:
    "select w.is_demo from public.applications t join public.workspaces w on w.id = t.workspace_id where t.id = $1",
  workspace: "select w.is_demo from public.workspaces w where w.id = $1",
  dealSend:
    "select w.is_demo from public.deal_sends t join public.workspaces w on w.id = t.workspace_id where t.id = $1",
} as const;

/** Runs a job in its workspace's scope. A missing row counts as not the demo. */
export async function forWorkspace<T>(
  db: Db,
  lookup: keyof typeof DEMO_LOOKUP,
  id: string,
  run: () => Promise<T>,
): Promise<T> {
  const [row] = await db.query<{ is_demo: boolean }>(DEMO_LOOKUP[lookup], [id]);
  return scope.run(row?.is_demo === true, run);
}

/** The given provider, or the free stand-in inside a demo job. */
export function demoSafeProvider(provider: AiProvider): AiProvider {
  return {
    generateStructured: (request) =>
      (inDemo() ? standInProvider : provider).generateStructured(request),
  };
}

/** The given mailer, dropping every email inside a demo job. */
export function demoSafeMailer(mailer: Mailer | undefined): Mailer | undefined {
  if (!mailer) return undefined;
  return {
    provider: mailer.provider,
    send: (mail) => (inDemo() ? Promise.resolve({ id: "demo-not-sent" }) : mailer.send(mail)),
  };
}
