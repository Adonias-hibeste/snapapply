import type { Budget } from "@applyvue/core/budget";
import type { Channel } from "@applyvue/core/pipeline/schema";
import type { RedFlagKind } from "@applyvue/ai/pipeline/fit";

export interface Post {
  id: string;
  text: string;
  note?: string;
  expected: {
    input_kind: "job_post" | "recruiter_reply" | "general" | "other";
    channel: Channel | null;
    company: string | null;
    role: string | null;
    contact_email: string | null;
    deadline?: string;
    /** The budget as parsed from what the reader copied; null for no amount. Unchecked if absent. */
    budget?: Budget | null;
    /** The post's real requirements and asks, for measuring matching on its own. */
    requirements: string[];
    asks: string[];
    /** Project keys that count as the right best match; null when no project fits. */
    best: string[] | null;
    /** Verdicts that count as right; null when the post is not scored. */
    verdict: ("apply" | "maybe" | "skip")[] | null;
    red_flags: RedFlagKind[];
  };
}

const plain = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/** Same text give or take case, punctuation and extra words ("Flutter Developer (contract)"). */
export function loosely(actual: string | null, expected: string | null): boolean {
  if (!actual || !expected) return !actual && !expected;
  return plain(actual).includes(plain(expected)) || plain(expected).includes(plain(actual));
}
