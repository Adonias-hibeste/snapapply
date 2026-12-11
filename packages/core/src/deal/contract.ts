/**
 * Contract templates and the clause library (M5 step 4, D67). A contract is a deal document
 * made of `clause` blocks. Each clause has library text with values from the deal (names,
 * prices, days), a plain-English hint for the sidebar, and may be switched off or edited.
 * Turning a clause on puts the library text back in its usual place. Templates only pick which
 * clauses start on. None of this is legal advice; the page says so next to the contract.
 */
import type { NewId } from "../documents.js";
import {
  CLAUSE_KEYS,
  type ClauseBlock,
  type ClauseKey,
  type DataBlockKey,
  type DealDoc,
  type DealInline,
  type FlowBlock,
  type VariableKey,
} from "./document.js";

export const CONTRACT_TEMPLATES = [
  "fixed_price",
  "milestone_sow",
  "hourly_retainer",
  "mutual_nda",
] as const;
export type ContractTemplate = (typeof CONTRACT_TEMPLATES)[number];

export const CLAUSE_GROUPS = [
  "Basics",
  "Money",
  "Working together",
  "Protection",
  "Legal",
] as const;
export type ClauseGroup = (typeof CLAUSE_GROUPS)[number];

/** Small builders so the library below reads like the text it makes. */
type Part = string | { v: VariableKey };
type Piece = { p: Part[] } | { list: Part[][] } | { table: DataBlockKey };
const v = (key: VariableKey): Part => ({ v: key });

interface ClauseDef {
  title: string;
  group: ClauseGroup;
  /** One or two sentences on what the clause does for the user, shown next to the switch. */
  hint: string;
  body: Piece[];
}

export const CLAUSES: Record<ClauseKey, ClauseDef> = {
  parties: {
    title: "Who this is between",
    group: "Basics",
    hint: "Names both sides. Use the names each side is legally known by.",
    body: [
      {
        p: [
          "This agreement is between ",
          v("provider.name"),
          ' ("the Provider") and ',
          v("client.name"),
          " of ",
          v("client.company"),
          ' ("the Client").',
        ],
      },
    ],
  },
  nda_parties: {
    title: "Who this is between",
    group: "Basics",
    hint: "Names both sides of the NDA. Both may share private information, so both are bound.",
    body: [
      {
        p: [
          "This agreement is between ",
          v("provider.name"),
          " and ",
          v("client.name"),
          " of ",
          v("client.company"),
          ". Each side may share confidential information with the other, and the same rules apply to both.",
        ],
      },
    ],
  },
  nda_purpose: {
    title: "Why information is shared",
    group: "Basics",
    hint: "Limits what the other side may use your information for.",
    body: [
      {
        p: [
          "Information is shared only to discuss and carry out a possible project between the two sides, and may not be used for anything else.",
        ],
      },
    ],
  },
  nda_definition: {
    title: "What counts as confidential",
    group: "Protection",
    hint: "Defines what is protected, so there is no argument later about what was private.",
    body: [
      {
        p: [
          "Confidential information is anything one side shares that is marked as confidential, or that a reasonable person would see as private, such as plans, code, designs, customer data and prices.",
        ],
      },
    ],
  },
  nda_exclusions: {
    title: "What does not count",
    group: "Protection",
    hint: "The usual exceptions. Without them, an NDA can cover things that were never secret.",
    body: [
      { p: ["Information is not confidential if it:"] },
      {
        list: [
          ["is or becomes public through no fault of the side that received it,"],
          ["was already known to the side that received it before it was shared,"],
          ["comes from someone else who was free to share it, or"],
          ["is developed independently, without using the shared information."],
        ],
      },
    ],
  },
  nda_duties: {
    title: "Keeping it safe",
    group: "Protection",
    hint: "What each side must do to protect the other's information.",
    body: [
      {
        p: [
          "Each side protects the other's confidential information at least as carefully as its own, shares it only with people who need it for the purpose above and are bound by similar duties, and tells the other side promptly about any leak.",
        ],
      },
    ],
  },
  nda_required: {
    title: "When the law requires it",
    group: "Legal",
    hint: "Lets either side obey a court or the law without breaking the NDA.",
    body: [
      {
        p: [
          "A side may share confidential information when the law or a court requires it. Where allowed, it tells the other side first, so the other side can respond.",
        ],
      },
    ],
  },
  nda_term: {
    title: "How long it lasts",
    group: "Legal",
    hint: "How many years the duties last. Two to five years is common.",
    body: [
      {
        p: [
          "These duties last for ",
          v("terms.confidentiality_years"),
          " from the date this agreement is signed.",
        ],
      },
    ],
  },
  nda_return: {
    title: "Returning information",
    group: "Protection",
    hint: "Makes sure your files do not stay with the other side after the talks end.",
    body: [
      {
        p: [
          "When asked, each side returns or deletes the other's confidential information, except copies the law requires it to keep.",
        ],
      },
    ],
  },
  scope: {
    title: "The work",
    group: "Basics",
    hint: "Ties the contract to the price table, so the scope and the price cannot drift apart.",
    body: [
      {
        p: [
          "The Provider will deliver the work listed below. Anything not listed is outside this agreement.",
        ],
      },
      { table: "budget_table" },
    ],
  },
  milestones: {
    title: "Milestones and dates",
    group: "Basics",
    hint: "Puts the timeline in the contract. Dates come from the Timeline tab.",
    body: [
      {
        p: [
          "Work starts on ",
          v("project.start"),
          " and is planned to end on ",
          v("project.end"),
          ". The milestones are:",
        ],
      },
      { table: "timeline_table" },
    ],
  },
  payment: {
    title: "Payment",
    group: "Money",
    hint: "When you get paid. A deposit before work starts protects you if the client walks away.",
    body: [
      {
        p: [
          "The Client pays ",
          v("deal.total"),
          " in the payments below. The deposit of ",
          v("deal.deposit"),
          " is due on signing, and work starts once it arrives. Each invoice is due within ",
          v("terms.payment_days"),
          ".",
        ],
      },
      { table: "payment_schedule" },
    ],
  },
  hourly: {
    title: "Hourly rate",
    group: "Money",
    hint: "For work billed by the hour. A timesheet with each invoice avoids most disputes.",
    body: [
      {
        p: [
          "The Provider charges ",
          v("terms.hourly_rate"),
          " per hour, counted in quarter hours, and sends a timesheet with each invoice. Invoices are sent monthly and are due within ",
          v("terms.payment_days"),
          ".",
        ],
      },
    ],
  },
  retainer: {
    title: "Monthly retainer",
    group: "Money",
    hint: "Reserves your time each month for a fixed fee. Says what happens to unused hours.",
    body: [
      {
        p: [
          "The Client reserves ",
          v("terms.retainer_hours"),
          " of the Provider's time each month, paid at the start of the month. Unused hours do not carry over. Extra hours are charged at ",
          v("terms.hourly_rate"),
          " per hour.",
        ],
      },
    ],
  },
  late_payment: {
    title: "Late payment",
    group: "Money",
    hint: "Lets you stop work while an invoice is unpaid, without breaking the contract.",
    body: [
      {
        p: [
          "If a payment is late, the Provider may pause work until it is paid. The dates in this agreement move by the length of the pause.",
        ],
      },
    ],
  },
  client_duties: {
    title: "What the Client provides",
    group: "Working together",
    hint: "Your dates depend on the client's content and feedback. This says delays on their side move the dates.",
    body: [
      {
        p: [
          "The Client provides the content, access and feedback the work needs, on time. Delays on the Client's side move the dates by the same amount.",
        ],
      },
    ],
  },
  revisions: {
    title: "Reviews and changes",
    group: "Working together",
    hint: "Limits rounds of changes and says when a delivery counts as accepted, so reviews cannot go on forever.",
    body: [
      {
        p: [
          "Each delivery includes ",
          v("terms.revision_rounds"),
          " of changes, asked for within the review time in the timeline. A delivery is accepted when the Client approves it, or when the review time ends without written feedback.",
        ],
      },
    ],
  },
  change_requests: {
    title: "New requests",
    group: "Working together",
    hint: "New ideas mid-project are quoted before you do them, so scope creep is paid for.",
    body: [
      {
        p: [
          "Work outside this agreement is quoted separately and starts only once both sides agree in writing. It may change the price and the dates.",
        ],
      },
    ],
  },
  ownership: {
    title: "Who owns the work",
    group: "Protection",
    hint: "The client owns the result once they have paid in full. You keep your own tools and code you reuse.",
    body: [
      {
        p: [
          "Once the Client has paid in full, the Client owns the final deliverables. The Provider keeps ownership of tools, code and know-how they had before this project or made for general use, and gives the Client a lasting right to use them as part of the deliverables.",
        ],
      },
    ],
  },
  portfolio: {
    title: "Portfolio use",
    group: "Protection",
    hint: "Lets you show the finished work to future clients. Some clients will ask to remove it.",
    body: [
      {
        p: [
          "The Provider may show the finished work in their portfolio, unless the Client asks in writing not to. Confidential information is never shown.",
        ],
      },
    ],
  },
  confidentiality: {
    title: "Confidentiality",
    group: "Protection",
    hint: "Both sides keep the other's private information private.",
    body: [
      {
        p: [
          "Both sides keep the other's private information confidential while this agreement runs and for ",
          v("terms.confidentiality_years"),
          " after it ends.",
        ],
      },
    ],
  },
  independent: {
    title: "Working relationship",
    group: "Legal",
    hint: "Says you are a contractor, not an employee, which matters for tax and benefits.",
    body: [
      {
        p: [
          "The Provider is an independent contractor, not an employee, and is responsible for their own taxes, tools and working hours.",
        ],
      },
    ],
  },
  non_solicit: {
    title: "Hiring each other's people",
    group: "Legal",
    hint: "Optional. Stops either side hiring the other's people from this project for a year.",
    body: [
      {
        p: [
          "While this agreement runs and for 12 months after, neither side hires people the other side put on this project without written agreement.",
        ],
      },
    ],
  },
  warranty: {
    title: "Fixing problems",
    group: "Protection",
    hint: "A short period where you fix bugs for free. It shows confidence and sets a clear end.",
    body: [
      {
        p: [
          "For 30 days after the final delivery, the Provider fixes defects in the delivered work at no charge. This does not cover changes made by others or new features.",
        ],
      },
    ],
  },
  liability: {
    title: "Limit of liability",
    group: "Legal",
    hint: "Caps what you could owe if something goes wrong, usually at the amount paid.",
    body: [
      {
        p: [
          "Neither side is liable for indirect or consequential losses. Each side's total liability under this agreement is limited to the amount paid under it.",
        ],
      },
    ],
  },
  termination: {
    title: "Ending the agreement",
    group: "Legal",
    hint: "How either side can end it, and that you are paid for work done up to then.",
    body: [
      {
        p: [
          "Either side may end this agreement with ",
          v("terms.notice_days"),
          " of written notice. The Client pays for work done up to the end date, and the Provider hands that work over once it is paid.",
        ],
      },
    ],
  },
  governing_law: {
    title: "Governing law",
    group: "Legal",
    hint: "Which country's or state's law applies. Usually where you or the client are based.",
    body: [{ p: ["This agreement is governed by the laws of ", v("terms.governing_law"), "."] }],
  },
  entire: {
    title: "Whole agreement",
    group: "Legal",
    hint: "Says only what is written here counts, not earlier emails or calls.",
    body: [
      {
        p: [
          "This agreement, with the documents it refers to, is the whole agreement between the two sides. Changes count only when made in writing and agreed by both.",
        ],
      },
    ],
  },
  signatures: {
    title: "Signatures",
    group: "Basics",
    hint: "Who signs for each side.",
    body: [
      {
        p: ["Signed by ", v("provider.name"), " for the Provider and ", v("client.name"), "."],
      },
    ],
  },
};

const SERVICE_END: ClauseKey[] = [
  "ownership",
  "confidentiality",
  "independent",
  "liability",
  "termination",
  "governing_law",
  "entire",
  "signatures",
];

export const TEMPLATES: Record<
  ContractTemplate,
  { title: string; description: string; clauses: ClauseKey[] }
> = {
  fixed_price: {
    title: "Fixed price agreement",
    description: "One price for a defined piece of work, with a deposit and set payments.",
    clauses: [
      "parties",
      "scope",
      "payment",
      "late_payment",
      "client_duties",
      "revisions",
      "change_requests",
      "ownership",
      "portfolio",
      "confidentiality",
      "independent",
      "warranty",
      "liability",
      "termination",
      "governing_law",
      "entire",
      "signatures",
    ],
  },
  milestone_sow: {
    title: "Statement of work",
    description: "Work in milestones with dates, each paid on delivery.",
    clauses: [
      "parties",
      "scope",
      "milestones",
      "payment",
      "late_payment",
      "client_duties",
      "revisions",
      "change_requests",
      ...SERVICE_END,
    ],
  },
  hourly_retainer: {
    title: "Hourly or retainer agreement",
    description: "Ongoing work billed by the hour, or a set number of hours each month.",
    clauses: [
      "parties",
      "scope",
      "hourly",
      "retainer",
      "late_payment",
      "client_duties",
      "change_requests",
      ...SERVICE_END,
    ],
  },
  mutual_nda: {
    title: "Mutual NDA",
    description: "Both sides keep what they share private, before or alongside the project.",
    clauses: [
      "nda_parties",
      "nda_purpose",
      "nda_definition",
      "nda_exclusions",
      "nda_duties",
      "nda_required",
      "nda_term",
      "nda_return",
      "governing_law",
      "entire",
      "signatures",
    ],
  },
};

const inline = (parts: Part[]): DealInline[] =>
  parts.map((x) =>
    typeof x === "string" ? { type: "text", text: x } : { type: "variable", attrs: { key: x.v } },
  );

/** The library text of a clause as blocks, with a heading. */
export function clauseBlock(key: ClauseKey, newId: NewId): ClauseBlock {
  const def = CLAUSES[key];
  const blocks: FlowBlock[] = [
    { type: "heading", attrs: { id: newId(), level: 2 }, content: inline([def.title]) },
  ];
  for (const piece of def.body) {
    if ("p" in piece)
      blocks.push({ type: "paragraph", attrs: { id: newId() }, content: inline(piece.p) });
    else if ("table" in piece)
      blocks.push({ type: "dataBlock", attrs: { id: newId(), key: piece.table } });
    else
      blocks.push({
        type: "bulletList",
        attrs: { id: newId() },
        content: piece.list.map((item) => ({
          type: "listItem",
          attrs: { id: newId() },
          content: [{ type: "paragraph", attrs: { id: newId() }, content: inline(item) }],
        })),
      });
  }
  return { type: "clause", attrs: { id: newId(), key }, content: blocks };
}

/** A new contract: the template's title and the clauses it starts with. */
export function contractTemplate(template: ContractTemplate, newId: NewId): DealDoc {
  const def = TEMPLATES[template];
  return {
    type: "doc",
    content: [
      { type: "heading", attrs: { id: newId(), level: 1 }, content: inline([def.title]) },
      ...def.clauses.map((k) => clauseBlock(k, newId)),
    ],
  };
}

/** The clauses that are on in a document. */
export function clausesIn(doc: DealDoc): Set<ClauseKey> {
  const on = new Set<ClauseKey>();
  for (const b of doc.content) if (b.type === "clause") on.add(b.attrs.key);
  return on;
}

const ORDER = new Map<ClauseKey, number>(CLAUSE_KEYS.map((k, i) => [k, i]));
const rank = (k: ClauseKey): number => ORDER.get(k) ?? CLAUSE_KEYS.length;

/**
 * Turns a clause on (the library text, after the clauses that come before it) or off (removed,
 * edits and all). Returns the same document when nothing changes.
 */
export function toggleClause(doc: DealDoc, key: ClauseKey, on: boolean, newId: NewId): DealDoc {
  const present = clausesIn(doc).has(key);
  if (on === present) return doc;
  if (!on) {
    return {
      ...doc,
      content: doc.content.filter((b) => !(b.type === "clause" && b.attrs.key === key)),
    };
  }
  // After the last clause that comes earlier; before the first one if none does; else at the end.
  let at = -1;
  doc.content.forEach((b, i) => {
    if (b.type === "clause" && rank(b.attrs.key) < rank(key)) at = i + 1;
  });
  if (at === -1) {
    const next = doc.content.findIndex((b) => b.type === "clause");
    at = next === -1 ? doc.content.length : next;
  }
  const content = [...doc.content];
  content.splice(at, 0, clauseBlock(key, newId));
  return { ...doc, content };
}

/** Puts a clause's library text back, in the same place. */
export function resetClause(doc: DealDoc, key: ClauseKey, newId: NewId): DealDoc {
  return {
    ...doc,
    content: doc.content.map((b) =>
      b.type === "clause" && b.attrs.key === key ? clauseBlock(key, newId) : b,
    ),
  };
}

/** JSON without block ids, so two texts compare by what they say. */
const shape = (value: unknown): string =>
  JSON.stringify(value, (k, x: unknown) => (k === "id" ? undefined : x));

/** Whether the user changed a clause's text from the library's. */
export function clauseEdited(doc: DealDoc, key: ClauseKey): boolean {
  const found = doc.content.find(
    (b): b is ClauseBlock => b.type === "clause" && b.attrs.key === key,
  );
  if (!found) return false;
  let n = 0;
  const fresh = clauseBlock(key, () => String(n++));
  return shape(found.content) !== shape(fresh.content);
}
