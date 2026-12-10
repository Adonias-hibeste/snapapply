import { channelFromNote } from "@applyvue/core/pipeline/channel";
import { EMAIL_PATTERN } from "./extract.js";
import type { JobExtraction } from "@applyvue/core/pipeline/schema";

const MIN_CONFIDENCE = 0.7;

export type Question =
  | { field: "role"; prompt: string }
  | { field: "channel"; prompt: string }
  | { field: "contact_email"; prompt: string }
  | { field: "contact_name"; prompt: string }
  | { field: "company"; prompt: string }
  | { field: "code"; index: number; prompt: string };

export function questionsFor(job: JobExtraction): Question[] {
  if (job.input_kind === "general") return nameQuestions(job);
  if (job.input_kind !== "job_post") return [];
  const questions: Question[] = [];

  if (!job.role.value && !job.company.value) {
    questions.push({
      field: "role",
      prompt: "I couldn't find a role or company. What is the job?",
    });
  }
  if (job.channel_confidence < 0.5) {
    questions.push({
      field: "channel",
      prompt: "How should you apply: email, LinkedIn, connection note, Upwork, chat or form?",
    });
  }
  const email = job.contact_email;
  if (job.channel === "email" && (!email.value || email.confidence < MIN_CONFIDENCE)) {
    questions.push({
      field: "contact_email",
      prompt: email.value
        ? `I'm not sure about the email address. I read "${email.value}". Reply "yes" if that is right, or send the correct one.`
        : "This is an email application but I see no address. What is it?",
    });
  }
  const company = job.company;
  if (company.value && company.confidence < MIN_CONFIDENCE) {
    questions.push({
      field: "company",
      prompt: `The company name looks cut off or unclear: I read "${company.value}". Send the full name, reply "yes" if it is right, or "skip" to leave the company out.`,
    });
  }
  const name = job.contact_name;
  if (name.value && name.confidence < MIN_CONFIDENCE) {
    questions.push({
      field: "contact_name",
      prompt: `Is the contact's name "${name.value}"? Send the correct spelling.`,
    });
  }
  for (let index = job.codes.length - 1; index >= 0; index--) {
    const code = job.codes[index];
    if (code && code.confidence < MIN_CONFIDENCE) {
      questions.push({
        field: "code",
        index,
        prompt: `Please check this code: I read "${code.value}". Reply "yes" if that is right, or send it exactly as written.`,
      });
    }
  }
  return questions;
}

function nameQuestions(job: JobExtraction): Question[] {
  const name = job.contact_name;
  if (!name.value || name.confidence >= MIN_CONFIDENCE) return [];
  return [
    {
      field: "contact_name",
      prompt: `Is the person's name "${name.value}"? Send the correct spelling.`,
    },
  ];
}

export type Answer = { ok: true; job: JobExtraction } | { ok: false; retry: string };

export function applyAnswer(job: JobExtraction, question: Question, answer: string): Answer {
  const text = answer.trim();
  const skip = /^skip$/i.test(text);
  const keep = /^(yes|y|correct|ok)$/i.test(text);
  const next = structuredClone(job);
  const confirmed = (value: string | null) => ({ value, confidence: value ? 1 : 0 });

  switch (question.field) {
    case "role":
      if (!skip) next.role = confirmed(text);
      return { ok: true, job: next };
    case "channel": {
      const channel = channelFromNote(text);
      if (!channel && !skip) {
        return { ok: false, retry: "Reply with: email, linkedin, note, upwork, chat or form." };
      }
      next.channel = channel ?? next.channel;
      next.channel_confidence = 1;
      return { ok: true, job: next };
    }
    case "contact_email":
      if (skip) next.contact_email = confirmed(null);
      else if (keep && next.contact_email.value) next.contact_email.confidence = 1;
      else if (EMAIL_PATTERN.test(text)) next.contact_email = confirmed(text);
      else return { ok: false, retry: "That doesn't look like an email. Send it again, or skip." };
      return { ok: true, job: next };
    case "company":
      if (skip) next.company = confirmed(null);
      else if (keep) next.company.confidence = 1;
      else next.company = confirmed(text);
      return { ok: true, job: next };
    case "contact_name":
      if (skip) next.contact_name = confirmed(null);
      else if (keep) next.contact_name.confidence = 1;
      else next.contact_name = confirmed(text);
      return { ok: true, job: next };
    case "code": {
      const code = next.codes[question.index];
      if (!code) return { ok: true, job: next };
      if (skip) next.codes.splice(question.index, 1);
      else {
        if (!keep) code.value = text;
        code.confidence = 1;
      }
      return { ok: true, job: next };
    }
  }
}
