import { AiError, type AiProvider, type Usage } from "../provider.js";
import { draftText, runChecks } from "@applyvue/core/checks/index";
import {
  capitaliseSentences,
  capitaliseI,
  normalizeLink,
  opening,
  restoreNames,
  signatureLast,
} from "@applyvue/core/checks/text";
import type { LoadedProfile } from "@applyvue/core/profile/store";
import type { SampleChannel } from "@applyvue/core/profile/style";
import { channelSpec, type DraftKind } from "@applyvue/core/pipeline/channelSpecs";
import { buildDraftSystem, buildDraftText, factIds, factLines, postFacts } from "./draftPrompt.js";
import { draftSchema, type DraftContent } from "@applyvue/core/pipeline/draftSchema";
import type { Channel, JobExtraction } from "@applyvue/core/pipeline/schema";
import { qualityReport, type QualityItem } from "@applyvue/core/pipeline/quality";
import { reviewDraft } from "./truthCheck.js";

export const MAX_FIX_ROUNDS = 2;
const UNCHECKED = "The truth check did not run. Check every claim yourself before sending.";

export interface DraftDeps {
  provider: AiProvider;
  draftModel: string;
  checkModel: string;
  connectionNoteLimit: number;
  // Called when the draft moves from writing to the quality checks, to update the status message.
  onCheck?: (() => Promise<void>) | undefined;
}

export interface DraftInput {
  job: JobExtraction;
  kind: DraftKind;
  channel: Channel;
  profile: LoadedProfile;
  note?: string | undefined;
  instruction?: string | undefined;
  previous?: DraftContent | undefined;
  previousOpening?: string | undefined;
  incoming?: string | undefined;
}

export interface DraftResult {
  content: DraftContent;
  unresolved: string[];
  rounds: number;
  usage: Usage;
  opening: string;
  quality: QualityItem[];
}

export function questionsToAnswer(job: JobExtraction, channel: Channel): string[] {
  const fields = channel === "form" ? job.form_fields.filter((f) => /\?/.test(f)) : [];
  const all = [...job.screening_questions, ...fields].map((q) => q.replace(/\s*\*$/, "").trim());
  return [...new Set(all)];
}

const ownerSaid = (input: DraftInput): string[] =>
  [input.note, input.instruction].filter((s): s is string => Boolean(s));

const LINK = /https?:\/\/\S+/g;

function profileLinks({ profile }: LoadedProfile): string[] {
  return profile.facts.flatMap((f) => f.text.match(LINK) ?? []);
}

function tidy(content: DraftContent, names: string[]): DraftContent {
  const fix = (s: string) =>
    restoreNames(capitaliseI(capitaliseSentences(s.replace(/[’‘]/g, "'").trim())), names);
  return {
    ...content,
    subject: content.subject?.trim() || null,
    body: signatureLast(fix(content.body)),
    form_answers: content.form_answers.map((a) => ({ ...a, answer: fix(a.answer) })),
    fit_score:
      typeof content.fit_score === "number"
        ? Math.round(Math.min(100, Math.max(0, content.fit_score)))
        : null,
    fit_reasons: content.fit_reasons
      .map((r) => r.trim())
      .filter(Boolean)
      .slice(0, 3),
  };
}

async function check(deps: DraftDeps, input: Omit<Parameters<typeof reviewDraft>[2], "thinking">) {
  for (const thinking of [true, false]) {
    try {
      return await reviewDraft(deps.provider, deps.checkModel, { ...input, thinking });
    } catch (error) {
      if (!(error instanceof AiError)) throw error;
    }
  }
  return null;
}

export async function generateDraft(deps: DraftDeps, input: DraftInput): Promise<DraftResult> {
  const { job, profile, kind, channel } = input;
  const shorter = /\bshort(er)?\b/i.test(`${input.instruction ?? ""} ${input.note ?? ""}`);
  const spec = channelSpec(kind, channel, {
    connectionNoteLimit: deps.connectionNoteLimit,
    shorter,
  });
  const questions = kind === "application" ? questionsToAnswer(job, channel) : [];
  const sampleChannel: SampleChannel =
    kind === "application" || kind === "general" ? channel : kind;
  const system = buildDraftSystem(profile, sampleChannel, kind);
  const usage: Usage = { inputTokens: 0, outputTokens: 0, costUsd: 0 };
  const count = (u: Usage) => {
    usage.inputTokens += u.inputTokens;
    usage.outputTokens += u.outputTokens;
    usage.costUsd += u.costUsd;
  };

  const links = profileLinks(profile);
  const sampleHasEmoji = profile.style.samples.some(
    (s) => s.channel === sampleChannel && /\p{Extended_Pictographic}/u.test(s.text),
  );

  let fix: { draft: DraftContent; failures: string[] } | undefined;
  const history: string[][] = [];
  for (let round = 0; ; round++) {
    const generated = await deps.provider.generateStructured({
      model: deps.draftModel,
      system,
      text: buildDraftText({ ...input, kind, spec, questions, fix }),
      schemaName: "draft",
      schema: draftSchema,
    });
    count(generated.usage);
    const content = tidy(generated.data, [
      ...profile.proofs.map((p) => p.project.replace(/\s*\(.*\)$/, "")),
      job.company.value ?? "",
      job.contact_name.value ?? "",
    ]);
    if (!spec.subject) content.subject = null;
    if (kind !== "application") {
      content.fit_score = null;
      content.fit_reasons = [];
    }
    if (round === 0) await deps.onCheck?.();

    const failures = runChecks({
      draft: content,
      job,
      spec,
      questions,
      banned: profile.banned,
      factIds: factIds(profile),
      allowedLinks: [...new Set(links.map(normalizeLink))],
      ownerEmails: [],
      privateValues: profile.profile.privateValues,
      allowEmoji: sampleHasEmoji,
      previousOpening: input.previousOpening,
      requireCodes: kind === "application",
      numberSources: [
        ...factLines(profile),
        JSON.stringify(job),
        ...ownerSaid(input),
        input.incoming ?? "",
      ],
      amountSources: [...factLines(profile), ...ownerSaid(input)],
    });

    // The paid truth review only runs once the free code checks pass, or on the last round.
    const final = round >= MAX_FIX_ROUNDS;
    const review =
      failures.length > 0 && !final
        ? undefined
        : await check(deps, {
            facts: factLines(profile),
            post: JSON.stringify(postFacts(job)),
            message: draftText(content),
            applicantSaid: ownerSaid(input),
            instructions:
              kind === "application"
                ? [job.first_line_instruction ?? "", ...job.codes.map((c) => c.instruction)].filter(
                    Boolean,
                  )
                : [],
          });
    const unchecked = review === null;
    if (review) {
      count(review.usage);
      failures.push(
        ...review.data.unsupported.map((s) => `Not supported by the profile: ${s}`),
        ...review.data.instruction_missed.map((s) => `Instruction not followed: ${s}`),
        ...review.data.language_errors.map((s) => `Spelling or grammar: ${s}`),
      );
    }

    if (failures.length === 0 || round >= MAX_FIX_ROUNDS) {
      return {
        content,
        unresolved: unchecked ? [UNCHECKED, ...failures] : failures,
        rounds: round,
        usage,
        opening: opening(content.body),
        quality: qualityReport(history, failures, review != null),
      };
    }
    history.push(failures);
    fix = { draft: content, failures };
  }
}
