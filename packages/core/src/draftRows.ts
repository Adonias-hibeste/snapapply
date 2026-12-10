import type { DraftKind } from "./pipeline/channelSpecs.js";
import type { StoredDraft } from "./repository.js";

export const DRAFT_LABELS: Record<DraftKind, string> = {
  application: "Application",
  followup: "Follow-up",
  reply: "Reply",
  general: "Message",
};

/**
 * The drafts row for a draft: the web app's fields, plus the full draft under `draft`. The bot
 * and the worker both write it, so the web shows their drafts the same way.
 */
export function draftColumns(draft: StoredDraft) {
  return {
    kind: draft.kind,
    channel: draft.channel,
    instruction: draft.instruction ?? null,
    quality: draft.quality ?? [],
    content: {
      label: DRAFT_LABELS[draft.kind],
      subject: draft.content.subject,
      body: draft.content.body,
      answers: draft.content.form_answers.map(({ question, answer }) => ({ question, answer })),
      gaps: draft.content.gaps,
      unresolved: draft.unresolved ?? [],
      draft: draft.content,
      opening: draft.opening,
      incoming: draft.incoming ?? null,
    },
  };
}
