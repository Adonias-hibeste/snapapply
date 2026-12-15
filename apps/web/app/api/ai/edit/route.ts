// Quick edits, streamed as server-sent events: "delta" events with text as it is written, then
// "done" with the cleaned text, warnings and missing facts, or "error". The client can stop the
// stream (Esc); the run is then saved as cancelled.
import { isDemoUser } from "@/lib/demo/guard";
import { sameOrigin } from "@/lib/security/origin";
import { AiError } from "@applyvue/ai/provider";
import { cleanEdit, quickEdit, quickEditInput } from "@applyvue/ai/edit/quickEdit";
import { editWarnings } from "@applyvue/core/checks/edit";
import {
  bannedPhrases,
  editProvider,
  QUICK_EDITS_PER_HOUR,
  quickEditsLastHour,
  recordQuickEdit,
} from "@/lib/ai/quickEdit";
import { countAiEdit } from "@/lib/plans";
import { supabaseServer } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const json = (status: number, error: string) => Response.json({ error }, { status });
const event = (name: string, data: unknown) =>
  new TextEncoder().encode(`event: ${name}\ndata: ${JSON.stringify(data)}\n\n`);

export async function POST(request: Request): Promise<Response> {
  if (!sameOrigin(request)) return json(403, "Refused.");
  // Same checks as app pages, answered with a status instead of a redirect.
  const supabase = await supabaseServer();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return json(401, "Sign in again.");
  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal?.nextLevel === "aal2" && aal.currentLevel !== "aal2") {
    return json(401, "Enter your two-factor code again.");
  }
  const { data: member } = await supabase
    .from("members")
    .select("workspace_id")
    .eq("user_id", auth.user.id)
    .order("created_at")
    .limit(1)
    .maybeSingle();
  if (!member) return json(403, "No workspace for this account.");
  const workspaceId = member.workspace_id;

  const input = quickEditInput.safeParse(await request.json().catch(() => null));
  if (!input.success) return json(400, "Select some text (up to 4000 characters) and an action.");
  if ((await quickEditsLastHour(supabase, workspaceId)) >= QUICK_EDITS_PER_HOUR) {
    return json(429, "That's a lot of edits this hour. Try again in a few minutes.");
  }
  const limit = await countAiEdit(supabase, workspaceId);
  if (limit) {
    return Response.json(
      { error: limit.error, upgrade: limit.upgrade },
      { status: limit.upgrade ? 402 : 429 },
    );
  }

  const banned = await bannedPhrases(supabase, workspaceId);
  const { provider, model } = editProvider(isDemoUser(auth.user));
  const started = Date.now();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let text = "";
      try {
        for await (const e of quickEdit(
          { provider, model, banned, signal: request.signal },
          input.data,
        )) {
          if (e.type === "delta") {
            text += e.text;
            controller.enqueue(event("delta", { text: e.text }));
            continue;
          }
          const after = cleanEdit(text, input.data.text);
          const checks = editWarnings({ before: input.data.text, after, banned });
          controller.enqueue(
            event("done", { text: after, ...checks, firstTokenMs: e.firstTokenMs }),
          );
          await recordQuickEdit({
            workspaceId,
            model: e.model,
            status: "ok",
            inputTokens: e.usage.inputTokens,
            outputTokens: e.usage.outputTokens,
            costUsd: e.usage.costUsd,
            firstTokenMs: e.firstTokenMs,
            latencyMs: e.latencyMs,
          });
        }
      } catch (error) {
        const kind = error instanceof AiError ? error.kind : "unknown";
        await recordQuickEdit({
          workspaceId,
          model,
          status: kind === "cancelled" ? "cancelled" : "error",
          errorKind: kind,
          firstTokenMs: null,
          latencyMs: Date.now() - started,
        }).catch(() => undefined);
        if (kind !== "cancelled") {
          controller.enqueue(
            event("error", {
              message:
                kind === "refusal"
                  ? "The model wouldn't edit this passage."
                  : "The edit failed on our side. Try again.",
            }),
          );
        }
      } finally {
        try {
          controller.close();
        } catch {
          // Already closed because the user stopped it.
        }
      }
    },
  });

  return new Response(stream, {
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-store, no-transform",
      // Stops proxies from holding the stream back until it ends.
      "x-accel-buffering": "no",
    },
  });
}
