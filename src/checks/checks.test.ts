import { describe, expect, it } from "vitest";
import { channelSpec } from "../pipeline/channelSpecs.js";
import type { DraftContent } from "../pipeline/draftSchema.js";
import { testJob } from "../pipeline/testJob.js";
import { runChecks, type CheckInput } from "./index.js";
import {
  capitaliseSentences,
  signatureLast,
  restoreNames,
  findContractions,
  findLinks,
  lowerMidSentenceI,
  opening,
} from "./text.js";

const draft = (body: string, extra: Partial<DraftContent> = {}): DraftContent => ({
  plan: { proof_ids: [], must_include: [], tone: "plain" },
  subject: null,
  body,
  form_answers: [],
  claims: [],
  gaps: [],
  ...extra,
});

const check = (
  body: string,
  extra: Partial<CheckInput> = {},
  content: Partial<DraftContent> = {},
) =>
  runChecks({
    draft: draft(body, content),
    job: testJob(),
    spec: channelSpec("application", "chat", { connectionNoteLimit: 200 }),
    questions: [],
    banned: ["leverage"],
    factIds: new Set(["post", "skills.ai.rag"]),
    allowedLinks: ["https://github.com/Adonias-hibeste"],
    ownerEmails: [],
    privateValues: ["Bole road 12"],
    allowEmoji: false,
    requireCodes: true,
    numberSources: ["3 month contract", "Budget: $1,500"],
    amountSources: [],
    ...extra,
  });

const GOOD = "Hi, i saw your backend role.\nI have built RAG systems and can share details.";

describe("contractions", () => {
  it.each(["i've built it", "I’m here", "do not stop, it's fine", "the team's app", "dont worry"])(
    "finds them in %s",
    (text) => {
      expect(findContractions(text)).not.toEqual([]);
    },
  );

  it("accepts full words", () => {
    expect(findContractions("i have built it and i am free, it is ready")).toEqual([]);
  });

  it("fails a draft but allows apostrophes inside a copied company name", () => {
    expect(check("i've seen your post")).toEqual([expect.stringContaining("contractions")]);
    const job = testJob({ company: { value: "Abebe's Bakery", confidence: 1 } });
    expect(check("i saw the post from Abebe's Bakery", { job })).toEqual([]);
  });
});

describe("runChecks", () => {
  it("passes a clean draft", () => {
    expect(check(GOOD)).toEqual([]);
  });

  it.each([
    ["We leverage it", "banned"],
    ["Good — fast", "dash"],
    ["One; two", "semicolon"],
    ["Great!", "exclamation"],
    ["My work (mobile)", "brackets"],
    ["Hi [Name], hello", "placeholder"],
    ["Nice 🚀", "emoji"],
    ["see leaddesk-demo.vercel.app", "Links"],
    ["write to me@else.com", "email"],
    ["call +251 911 234 567", "phone"],
    ["i live at Bole road 12", "private"],
    ["Hi Hanna,\nhello", "contact name"],
    ["a\nb\nc\nd\ne\nf\ng\nh\ni", "lines"],
  ])("flags %s", (body, expected) => {
    expect(check(body).join(" ")).toContain(expected);
  });

  it.each([
    "i would say 800 usd per month",
    "my rate is $25",
    "around 30 an hour",
    "1,500 dollars",
  ])("blocks a money amount the owner never gave: %s", (body) => {
    expect(check(body).join(" ")).toContain("rate or price");
  });

  it("allows amounts the owner gave and numbers from the post", () => {
    expect(check("my rate is $25", { amountSources: ["say $25"], numberSources: ["$25"] })).toEqual(
      [],
    );
    expect(check("happy with the 3 month contract")).toEqual([]);
    expect(check("i have 5 years of Flutter")[0]).toContain("numbers that are not");
  });

  it("allows profile links", () => {
    expect(check("code is at github.com/Adonias-hibeste")).toEqual([]);
  });

  it("requires codes in the first line and every screening answer", () => {
    const job = testJob({
      codes: [{ value: "GBRD3445", instruction: "start your proposal with it", confidence: 1 }],
    });
    const failures = check("hello\nGBRD3445", { job, questions: ["Which database?"] });
    expect(failures.join(" ")).toContain("first line");
    expect(failures.join(" ")).toContain("Question 1");
    expect(
      check(
        "GBRD3445 hello",
        { job, questions: ["Which database?"] },
        { form_answers: [{ number: 1, question: "q", answer: "Postgres" }] },
      ),
    ).toEqual([]);
  });

  it("rejects claims without real fact ids", () => {
    expect(check(GOOD, {}, { claims: [{ text: "10 years of Rust", fact_ids: [] }] })).toHaveLength(
      1,
    );
    expect(check(GOOD, {}, { claims: [{ text: "x", fact_ids: ["skills.rust"] }] })).toHaveLength(1);
    expect(check(GOOD, {}, { claims: [{ text: "x", fact_ids: ["skills.ai.rag"] }] })).toEqual([]);
  });

  it("enforces the connection note limit and email requirements", () => {
    const note = channelSpec("application", "linkedin_note", { connectionNoteLimit: 200 });
    expect(check("a".repeat(201), { spec: note })[0]).toContain("201 characters");
    const email = channelSpec("application", "email", { connectionNoteLimit: 200 });
    expect(check("too short", { spec: email }).join(" ")).toMatch(/subject.*Too short/);
  });

  it("refuses the same opening twice", () => {
    expect(check(GOOD, { previousOpening: opening(GOOD) })[0]).toContain("previous draft");
  });
});

describe("restoreNames", () => {
  it("keeps product names capitalised inside lower-case text", () => {
    expect(
      restoreNames("i built a whatsapp ai agent, shared on github, in node.js and flutter"),
    ).toBe("i built a WhatsApp ai agent, shared on GitHub, in Node.js and Flutter");
  });

  it("writes CV in capitals", () => {
    expect(restoreNames("Cv and links here. my cv is attached")).toBe(
      "CV and links here. my CV is attached",
    );
  });

  it("leaves links and email addresses exactly as written", () => {
    expect(
      restoreNames("see github at https://github.com/someone or whatsapp me@github.com", []),
    ).toBe("see GitHub at https://github.com/someone or WhatsApp me@github.com");
  });

  it("uses names from the profile and the post, and ignores partial words", () => {
    expect(restoreNames("i worked on leaddesk", ["LeadDesk"])).toBe("i worked on LeadDesk");
    expect(restoreNames("swiftly done, ioss", [])).toBe("swiftly done, ioss");
  });
});

describe("signatureLast", () => {
  const links = "Portfolio: https://a.example\nGitHub: https://b.example";

  it("moves links above the signature", () => {
    expect(signatureLast(`Hi Meron,\n\nText here.\n\nBest\nAdonias\n\n${links}`)).toBe(
      `Hi Meron,\n\nText here.\n\n${links}\n\nBest\nAdonias`,
    );
  });

  it("leaves an already correct or unrelated body alone", () => {
    const good = `Hi,\n\nText.\n\n${links}\n\nAdonias`;
    expect(signatureLast(good)).toBe(good);
    const sentence = "Hi,\n\nThanks for reading it all.\n\nPortfolio: https://a.example";
    expect(signatureLast(sentence)).toBe(sentence);
  });
});

describe("text helpers", () => {
  it("capitalises sentence starts without breaking product names or links", () => {
    expect(capitaliseSentences("i saw it. my work is here. iOS too. see me")).toBe(
      "I saw it. My work is here. iOS too. See me",
    );
    expect(capitaliseSentences("Done. github.com/x has it")).toBe("Done. github.com/x has it");
    expect(capitaliseSentences("i worked at Hababond Inc. on a platform. then left")).toBe(
      "I worked at Hababond Inc. on a platform. Then left",
    );
  });

  it("lowercases I only in the middle of a sentence", () => {
    expect(lowerMidSentenceI("I built it and I tested it.\nI can help, I think. I will.")).toBe(
      "I built it and i tested it.\nI can help, i think. I will.",
    );
  });

  it("finds bare domains but not email addresses or node.js", () => {
    expect(findLinks("mail a@b.com, use Node.js, see adonias-hibeste.vercel.app.")).toEqual([
      "adonias-hibeste.vercel.app",
    ]);
  });
});
