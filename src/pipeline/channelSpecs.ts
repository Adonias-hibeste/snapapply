import type { Channel } from "./schema.js";

export type DraftKind = "application" | "followup" | "reply" | "general";

export interface Spec {
  label: string;
  instructions: string;
  maxChars?: number;
  minWords?: number;
  maxWords?: number;
  minLines?: number;
  maxLines?: number;
  subject: boolean;
}

export function channelSpec(
  kind: DraftKind,
  channel: Channel,
  options: { connectionNoteLimit: number; shorter?: boolean },
): Spec {
  const subject = channel === "email";
  if (channel === "linkedin_note") {
    return {
      label: "LinkedIn connection note",
      instructions: `One short note of at most ${options.connectionNoteLimit} characters, no line breaks needed, no sign-off.`,
      maxChars: options.connectionNoteLimit,
      subject: false,
    };
  }
  if (kind === "general") {
    return {
      label: "Message",
      instructions:
        "Write the message the applicant asked for in their note. Match the length they ask for: a short message is 2 to 4 short lines. At most 120 words unless they ask for more. Include a link only if the note asks for one.",
      maxWords: 160,
      subject,
    };
  }
  if (kind === "followup") {
    return {
      label: "Follow-up message",
      instructions:
        "A short, polite follow-up on the earlier message. Under 60 words. Do not repeat the whole application. One clear question.",
      maxWords: 80,
      subject,
    };
  }
  if (kind === "reply") {
    return {
      label: "Reply to their message",
      instructions:
        "Answer their message directly, every question in order. Under 120 words. Never invent availability, rates, dates or notice periods; list those in gaps and leave them out.",
      maxWords: 150,
      subject,
    };
  }
  switch (channel) {
    case "linkedin_message":
      return {
        label: "LinkedIn message",
        instructions:
          "3 to 6 lines: a hook tied to their post, then 1 or 2 relevant proofs, then a clear next step.",
        minLines: 3,
        maxLines: 8,
        maxChars: 800,
        subject: false,
      };
    case "email":
      return {
        label: "Email application",
        instructions: options.shorter
          ? "A subject line and a body of 50 to 90 words."
          : "A subject line and a body of 90 to 130 words, including greeting and sign-off.",
        minWords: options.shorter ? 40 : 70,
        maxWords: options.shorter ? 100 : 150,
        subject: true,
      };
    case "upwork":
      return {
        label: "Upwork proposal",
        instructions:
          "Opening line tied to their problem, one relevant proof, a short approach in 2 or 3 sentences, one question for them. 100 to 180 words. Put screening answers in form_answers, not in the body.",
        maxWords: 230,
        subject: false,
      };
    case "chat":
      return {
        label: "Recruiter chat message",
        instructions:
          "Short and conversational, 2 to 4 lines of text. Links, if needed, go after the text, one per line with a label.",
        minLines: 1,
        maxLines: 8,
        maxChars: 600,
        subject: false,
      };
    case "form":
      return {
        label: "Application form answers",
        instructions:
          "Leave body empty. Answer each question in form_answers in 1 to 4 sentences. Skip fields you have no fact for (put them in gaps).",
        maxWords: 0,
        subject: false,
      };
  }
}
