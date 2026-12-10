import { describe, expect, it } from "vitest";
import { matchTerms } from "./matching.js";

const f = (value: string | null) => ({ value, confidence: 1 });

describe("matchTerms", () => {
  it("keeps the words that describe the work", () => {
    const terms = matchTerms({
      role: f("Senior Flutter Developer"),
      requirements: ["3+ years of Flutter", "Experience with Supabase or Node.js", "C# is a plus"],
      asks: ["Links to booking apps"],
    });
    expect(terms).toEqual([
      "senior",
      "flutter",
      "supabase",
      "node.js",
      "c#",
      "links",
      "booking",
      "apps",
    ]);
  });

  it("is empty when the job says nothing", () => {
    expect(matchTerms({ role: f(null), requirements: [], asks: [] })).toEqual([]);
  });
});
