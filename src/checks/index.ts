import { findBanned } from "../profile/banned.js";
import type { Spec } from "../pipeline/channelSpecs.js";
import type { DraftContent } from "../pipeline/draftSchema.js";
import type { JobExtraction } from "../pipeline/schema.js";
import {
  findAmounts,
  findContractions,
  findNumbers,
  findEmails,
  findLinks,
  findPhoneNumbers,
  nonEmptyLines,
  normalizeLink,
  opening,
  withoutProtected,
  words,
} from "./text.js";

export interface CheckInput {
  draft: DraftContent;
  job: JobExtraction;
  spec: Spec;
  questions: string[];
  banned: string[];
  // Ids the draft may cite: profile facts, proofs and "post".
  factIds: Set<string>;
  allowedLinks: string[];
  ownerEmails: string[];
  privateValues: string[];
  allowEmoji: boolean;
  previousOpening?: string | undefined;
  requireCodes: boolean;
  // Text that may supply numbers: profile facts, their post, and what the owner said.
  numberSources: string[];
  // Only these may supply money amounts. A budget in their post is not the owner's rate.
  amountSources: string[];
}

export function draftText(draft: DraftContent): string {
  return [draft.subject ?? "", draft.body, ...draft.form_answers.map((a) => a.answer)]
    .filter(Boolean)
    .join("\n");
}

export function runChecks(input: CheckInput): string[] {
  const { draft, job, spec } = input;
  const failures: string[] = [];
  const all = draftText(draft);
  const protectedStrings = [
    job.company.value ?? "",
    job.contact_name.value ?? "",
    job.role.value ?? "",
    ...job.codes.map((c) => c.value),
    ...input.allowedLinks,
  ];
  const prose = withoutProtected(all, protectedStrings);

  const contractions = findContractions(prose);
  if (contractions.length) {
    failures.push(
      `Contains contractions or apostrophes (${contractions.join(", ")}). Write the full words.`,
    );
  }
  const banned = findBanned(all, input.banned);
  if (banned.length) failures.push(`Uses banned phrases: ${banned.join(", ")}.`);
  if (/—|\s--\s/.test(prose)) failures.push("Contains a dash used as punctuation. Remove it.");
  if (prose.includes(";")) failures.push("Contains a semicolon.");
  if (prose.includes("!")) failures.push("Contains an exclamation mark.");
  if (/[()[\]]/.test(prose)) failures.push("Contains brackets.");
  if (/\{[^}]*\}|\[[^\]]*\]|\bX{3,}\b/.test(prose)) failures.push("Contains a placeholder.");
  if (!input.allowEmoji && /\p{Extended_Pictographic}/u.test(all)) {
    failures.push("Contains an emoji.");
  }

  if (spec.subject && !draft.subject?.trim()) failures.push("Missing a subject line.");
  const body = draft.body.trim();
  if (spec.maxWords !== 0 && !body) failures.push("The body is empty.");
  if (spec.maxChars && body.length > spec.maxChars) {
    failures.push(`Too long: ${body.length} characters, the limit is ${spec.maxChars}.`);
  }
  if (spec.maxWords && words(body) > spec.maxWords) {
    failures.push(`Too long: ${words(body)} words, the limit is ${spec.maxWords}.`);
  }
  if (spec.minWords && body && words(body) < spec.minWords) {
    failures.push(`Too short: ${words(body)} words, the minimum is ${spec.minWords}.`);
  }
  if (spec.maxLines && nonEmptyLines(body) > spec.maxLines) {
    failures.push(`Too many lines: ${nonEmptyLines(body)}, the limit is ${spec.maxLines}.`);
  }
  if (spec.minLines && nonEmptyLines(body) < spec.minLines) {
    failures.push(`Too few lines: write at least ${spec.minLines}.`);
  }

  if (input.requireCodes) {
    const firstLine = body.split("\n").find((line) => line.trim()) ?? "";
    for (const code of job.codes) {
      const where = `${code.instruction} ${job.first_line_instruction ?? ""}`;
      if (!all.includes(code.value)) {
        failures.push(`Missing the required code "${code.value}" (${code.instruction}).`);
      } else if (/\b(start|begin|first)/i.test(where) && !firstLine.includes(code.value)) {
        failures.push(`The code "${code.value}" must be in the first line.`);
      }
    }
    input.questions.forEach((question, i) => {
      const answered = draft.form_answers.some((a) => a.number === i + 1 && a.answer.trim());
      if (!answered) failures.push(`Question ${i + 1} is not answered: "${question}".`);
    });
  }

  const plain = withoutProtected(all, [...protectedStrings, ...findLinks(all)]);
  const owned = input.amountSources.join("\n").replaceAll(",", "");
  const amounts = findAmounts(plain).filter(
    (amount) => !findNumbers(amount).every((n) => findNumbers(owned).includes(n)),
  );
  if (amounts.length) {
    failures.push(
      `States a rate or price you were not given (${amounts.join(", ")}). Remove it and note it in gaps.`,
    );
  }
  const known = new Set(findNumbers(input.numberSources.join("\n")));
  const invented = findNumbers(plain).filter((n) => !known.has(n));
  if (invented.length && !amounts.length) {
    failures.push(`Contains numbers that are not in the profile or post: ${invented.join(", ")}.`);
  }

  const allowed = input.allowedLinks.map(normalizeLink);
  const badLinks = findLinks(all).filter((url) => !allowed.includes(normalizeLink(url)));
  if (badLinks.length) failures.push(`Links that are not in the profile: ${badLinks.join(", ")}.`);

  const knownEmails = [job.contact_email.value, ...input.ownerEmails].filter(Boolean);
  const badEmails = findEmails(all).filter((email) => !knownEmails.includes(email));
  if (badEmails.length) failures.push(`Unknown email addresses: ${badEmails.join(", ")}.`);

  const greeting = /^(?:hi|hello|hey|dear)[ \t]+([^,\n]{2,40}),/i.exec(body)?.[1]?.trim();
  if (greeting && !/^(there|team|all|hiring (team|manager))$/i.test(greeting)) {
    if (!job.contact_name.value?.includes(greeting)) {
      failures.push(`Greets "${greeting}", which is not the contact name in the post.`);
    }
  }

  const leaked = [
    ...input.privateValues.filter((value) => all.includes(value)),
    ...findPhoneNumbers(withoutProtected(all, protectedStrings)),
  ];
  if (leaked.length) failures.push("Contains a phone number or other private detail.");

  for (const claim of draft.claims) {
    if (claim.fact_ids.length === 0 || claim.fact_ids.some((id) => !input.factIds.has(id))) {
      failures.push(`This claim is not backed by the profile: "${claim.text}".`);
    }
  }

  if (input.previousOpening && body && opening(body) === input.previousOpening) {
    failures.push("Starts the same way as the previous draft. Change the opening.");
  }
  return failures;
}
