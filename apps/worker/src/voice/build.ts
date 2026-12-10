// Builds a workspace's voice profile from its samples when the user asks for it.
import type { Logger } from "pino";
import { buildVoiceProfile } from "@applyvue/ai/profile/voice";
import type { AiProvider } from "@applyvue/ai/provider";
import { MAX_VOICE_SAMPLES, MIN_VOICE_SAMPLES } from "@applyvue/core/voice";
import type { Db } from "../followups.js";

export interface VoiceBuilderOptions {
  provider: AiProvider;
  model: string;
  logger: Logger;
}

/** A failure the user should see, in plain words. */
export class VoiceError extends Error {}

export const TOO_FEW_SAMPLES = `Add at least ${String(MIN_VOICE_SAMPLES)} of your own messages first.`;

export async function buildVoice(
  db: Db,
  workspaceId: string,
  options: VoiceBuilderOptions,
): Promise<void> {
  const [row] = await db.query<{ workspace_id: string }>(
    `update public.voice_profiles set status = 'building', error = null
     where workspace_id = $1 and status = 'pending' returning workspace_id`,
    [workspaceId],
  );
  if (!row) return; // Already built, or taken by another job.
  const log = options.logger.child({ workspace: workspaceId });

  try {
    const samples = await db.query<{ channel: string; body: string }>(
      `select channel, body from public.voice_samples
       where workspace_id = $1 order by created_at desc limit $2`,
      [workspaceId, MAX_VOICE_SAMPLES],
    );
    if (samples.length < MIN_VOICE_SAMPLES) throw new VoiceError(TOO_FEW_SAMPLES);

    const started = Date.now();
    let built;
    try {
      built = await buildVoiceProfile(options.provider, options.model, samples);
    } catch (error) {
      await db.query(
        `insert into public.ai_runs (workspace_id, task, model, latency_ms, status, error_kind)
         values ($1, 'voice', $2, $3, 'error', $4)`,
        [
          workspaceId,
          options.model,
          Date.now() - started,
          (error as { kind?: string }).kind ?? "unknown",
        ],
      );
      throw new VoiceError("Building failed on our side. Try again in a minute.");
    }
    await db.transaction(async (tx) => {
      await tx.query(
        `insert into public.ai_runs
           (workspace_id, task, model, input_tokens, output_tokens, cost_micro_usd, latency_ms, status)
         values ($1, 'voice', $2, $3, $4, $5, $6, 'ok')`,
        [
          workspaceId,
          built.model,
          built.usage.inputTokens,
          built.usage.outputTokens,
          Math.round(built.usage.costUsd * 1_000_000),
          built.latencyMs,
        ],
      );
      await tx.query(
        `update public.voice_profiles
         set profile = $2, sample_count = $3, model = $4, built_at = now(), status = 'done'
         where workspace_id = $1`,
        [workspaceId, JSON.stringify(built.voice), samples.length, built.model],
      );
    });
    log.info({ samples: samples.length }, "voice built");
  } catch (error) {
    const message =
      error instanceof VoiceError ? error.message : "Something went wrong while building this.";
    if (!(error instanceof VoiceError)) log.error({ err: error }, "voice build failed");
    await db.query(
      `update public.voice_profiles set status = 'failed', error = $2 where workspace_id = $1`,
      [workspaceId, message.slice(0, 300)],
    );
  }
}
