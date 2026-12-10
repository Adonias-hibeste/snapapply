import { MemoryRepository } from "./memoryRepository.js";
import type { JobStatus, StoredDraft } from "@applyvue/core/repository";
import type { DraftKind } from "@applyvue/core/pipeline/channelSpecs";
import type { QualityItem } from "@applyvue/core/pipeline/quality";
import type { Channel, JobExtraction } from "@applyvue/core/pipeline/schema";
import { testJob } from "@applyvue/core/pipeline/testJob";

// Demo data for screenshots and the demo video. Every person, company and message here is
// invented. The persona is Sam Okello, the same made-up profile the evaluations use.

const DAY = 24 * 60 * 60 * 1000;
const sure = (value: string | null) => ({ value, confidence: value ? 0.97 : 0 });

const CHECKS = ["Truth check", "Required items", "Length", "Banned phrases", "Style", "Details"];
const quality = (fixed: string[] = []): QualityItem[] =>
  CHECKS.map((name) => ({ name, state: fixed.includes(name) ? "fixed" : "passed" }));

interface Version {
  kind?: DraftKind;
  channel?: Channel;
  subject?: string;
  body: string;
  fit?: number;
  reasons?: string[];
  gaps?: string[];
  fixed?: string[];
  instruction?: string;
  daysAgo: number;
}

interface DemoJob {
  role: string | null;
  company: string | null;
  contact: string | null;
  email?: string;
  channel: Channel;
  kind?: "general";
  context?: string;
  request?: string;
  requirements?: string[];
  asks?: string[];
  codes?: { value: string; instruction: string }[];
  daysAgo: number;
  versions: Version[];
  path: { to: JobStatus; daysAgo: number }[];
}

const JOBS: DemoJob[] = [
  {
    role: "Senior Flutter Developer",
    company: "Northwind Apps",
    contact: "Amina Yusuf",
    channel: "upwork",
    requirements: ["Flutter", "REST APIs", "Offline sync", "App Store releases"],
    asks: ["Portfolio", "Start proposal with BLUEFIN"],
    codes: [{ value: "BLUEFIN", instruction: "Start your proposal with BLUEFIN" }],
    daysAgo: 0,
    versions: [
      {
        body: "BLUEFIN\n\nHi Amina,\n\nYour booking app needs offline sync that doesn't lose changes. At Tidewater Apps I built the Flutter booking screens and the Node.js API behind them, so I know where sync usually breaks.\n\nI'd start with a short review of your current data flow, then build sync with clear conflict rules and tests around it.\n\nWhich part of the app do your users open most when they're offline?\n\nPortfolio: https://sam-okello.example.com\n\nSam",
        fit: 86,
        reasons: [
          "+ Flutter booking app at Tidewater Apps",
          "+ Node.js API behind it",
          "- No App Store release in profile",
        ],
        gaps: ["They ask about App Store releases. Your profile doesn't mention one."],
        fixed: ["Length"],
        daysAgo: 0,
      },
    ],
    path: [],
  },
  {
    role: "AI Engineer, Support Automation",
    company: "Lumen Health",
    contact: "Daniel Reyes",
    email: "careers@lumenhealth.example",
    channel: "email",
    requirements: ["RAG", "Tool calling", "TypeScript", "Evaluation"],
    asks: ["CV", "GitHub"],
    daysAgo: 2,
    versions: [
      {
        subject: "AI Engineer, Support Automation: Sam Okello",
        body: "Hi Daniel,\n\nYou're building support automation that has to answer from your own documents. I've built RAG features with tool calling in TypeScript, and I care about measuring answers, not just shipping them.\n\nFor a support assistant I'd start with a small evaluation set from real tickets, so every change to retrieval or prompts can be checked before it reaches patients.\n\nMy CV is attached, and my code is on GitHub.\n\nGitHub: https://github.com/sam-okello-example\n\nSam",
        fit: 81,
        reasons: ["+ RAG and tool calling", "+ TypeScript", "- No healthcare work in profile"],
        gaps: ["The role mentions healthcare. Your profile has no healthcare project."],
        daysAgo: 2,
      },
    ],
    path: [{ to: "sent", daysAgo: 2 }],
  },
  {
    role: "Mobile Engineer",
    company: "Kestrel Pay",
    contact: "Priya Nair",
    channel: "linkedin_message",
    requirements: ["Flutter", "Payments", "Security"],
    daysAgo: 9,
    versions: [
      {
        body: "Hi Priya,\n\nI saw Kestrel Pay is hiring a mobile engineer for the wallet app. I've built Flutter screens backed by a Node.js API at Tidewater Apps, and I'd like to bring that to a payments product.\n\nWould a short call next week work for you?\n\nSam",
        fit: 72,
        reasons: ["+ Flutter apps", "- No payments work in profile"],
        daysAgo: 9,
      },
      {
        body: "Hi Priya,\n\nKestrel Pay's wallet app caught my eye. I've built Flutter screens and the Node.js API behind them at Tidewater Apps, and I'd like to bring that to payments.\n\nOpen to a short call next week?\n\nSam",
        instruction: "Make it noticeably shorter.",
        daysAgo: 9,
      },
    ],
    path: [
      { to: "sent", daysAgo: 9 },
      { to: "replied", daysAgo: 6 },
      { to: "interview", daysAgo: 3 },
    ],
  },
  {
    role: null,
    company: "Brightwave Labs",
    contact: "Grace Mwangi",
    channel: "linkedin_message",
    kind: "general",
    context: "LinkedIn profile of Grace Mwangi, Head of Engineering at Brightwave Labs, Nairobi.",
    request: "Short message asking if her team has any openings for a full-stack developer.",
    daysAgo: 4,
    versions: [
      {
        kind: "general",
        body: "Hi Grace,\n\nI'm a full-stack developer in Nairobi working on AI features in TypeScript and Flutter. I've followed what Brightwave Labs is building and I'd love to help.\n\nIs your team hiring, now or in the next few months?\n\nSam",
        daysAgo: 4,
      },
    ],
    path: [{ to: "sent", daysAgo: 4 }],
  },
  {
    role: "Backend Engineer",
    company: "Orbit Logistics",
    contact: "Tomás Okafor",
    email: "jobs@orbitlogistics.example",
    channel: "email",
    requirements: ["Node.js", "Postgres", "Queues"],
    daysAgo: 16,
    versions: [
      {
        subject: "Backend Engineer application",
        body: "Hi Tomás,\n\nOrbit's routing API has to stay fast as shipments grow. I've built Node.js APIs on Postgres, including the API behind Tidewater's booking app.\n\nI'd be glad to walk you through how I'd keep your queues and database healthy under load.\n\nSam",
        fit: 77,
        reasons: ["+ Node.js and Postgres", "- No queue work in profile"],
        daysAgo: 16,
      },
      {
        kind: "followup",
        body: "Hi Tomás,\n\nFollowing up on my application for the Backend Engineer role. I'm still very interested and happy to share more about my Node.js work. Is the role still open?\n\nSam",
        daysAgo: 10,
      },
    ],
    path: [
      { to: "sent", daysAgo: 16 },
      { to: "replied", daysAgo: 8 },
      { to: "offer", daysAgo: 1 },
    ],
  },
  {
    role: "React Native Developer",
    company: "Atlas Learning",
    contact: "Lena Fischer",
    channel: "chat",
    requirements: ["React Native", "TypeScript"],
    daysAgo: 12,
    versions: [
      {
        body: "Hi Lena, I saw the React Native role at Atlas Learning. I build mobile apps in React Native and Flutter with TypeScript. Happy to share examples if it's still open.\n\nPortfolio: https://sam-okello.example.com\n\nSam",
        fit: 69,
        reasons: ["+ React Native", "- No education product in profile"],
        daysAgo: 12,
      },
    ],
    path: [
      { to: "sent", daysAgo: 12 },
      { to: "rejected", daysAgo: 5 },
    ],
  },
  {
    role: "Full-stack Developer",
    company: "Juniper AI",
    contact: "Omar Haddad",
    channel: "upwork",
    requirements: ["Next.js", "Postgres", "OpenAI-style APIs"],
    codes: [{ value: "JUNIPER-7", instruction: "Include JUNIPER-7 in the first line" }],
    daysAgo: 7,
    versions: [
      {
        body: "JUNIPER-7. Hi Omar,\n\nYour dashboard needs an AI summary that users can trust. I've built RAG features with tool calling in TypeScript and Next.js on Postgres.\n\nI'd keep summaries grounded in your own data and add a small test set so quality is measured.\n\nWhat does a good summary look like for your users?\n\nSam",
        fit: 84,
        reasons: ["+ Next.js and Postgres", "+ RAG and tool calling"],
        fixed: ["Required items"],
        daysAgo: 7,
      },
    ],
    path: [{ to: "sent", daysAgo: 7 }],
  },
  {
    role: "Flutter Engineer",
    company: "Meridian Travel",
    contact: null,
    channel: "form",
    requirements: ["Flutter", "Maps"],
    daysAgo: 21,
    versions: [
      {
        body: "Hi,\n\nI'm applying for the Flutter Engineer role. I built booking screens in Flutter at Tidewater Apps and would like to do the same for Meridian's travellers.\n\nSam",
        fit: 74,
        reasons: ["+ Flutter booking screens", "- No maps work in profile"],
        daysAgo: 21,
      },
    ],
    path: [
      { to: "sent", daysAgo: 21 },
      { to: "no_reply", daysAgo: 7 },
    ],
  },
  {
    role: "AI Product Engineer",
    company: "Harbor Finance",
    contact: "Sofia Mendes",
    channel: "linkedin_message",
    requirements: ["LLM apps", "TypeScript", "Product sense"],
    daysAgo: 28,
    versions: [
      {
        body: "Hi Sofia,\n\nHarbor's plan to explain spending in plain language is exactly the kind of AI feature I like building. I've shipped RAG features with tool calling in TypeScript.\n\nCould we talk this week?\n\nSam",
        fit: 79,
        reasons: ["+ LLM features in TypeScript", "- No finance work in profile"],
        daysAgo: 28,
      },
    ],
    path: [
      { to: "sent", daysAgo: 28 },
      { to: "replied", daysAgo: 24 },
      { to: "interview", daysAgo: 20 },
    ],
  },
  {
    role: "Node.js Developer",
    company: "Cobalt Studio",
    contact: "Kofi Mensah",
    channel: "chat",
    requirements: ["Node.js", "APIs"],
    daysAgo: 35,
    versions: [
      {
        body: "Hi Kofi, I saw you need a Node.js developer at Cobalt Studio. I've built Node.js APIs on Postgres for a Flutter app. Is the role still open?\n\nSam",
        fit: 71,
        reasons: ["+ Node.js APIs"],
        daysAgo: 35,
      },
    ],
    path: [
      { to: "sent", daysAgo: 35 },
      { to: "replied", daysAgo: 33 },
    ],
  },
  {
    role: "Mobile Developer",
    company: "Sable Health",
    contact: "Nadia Bello",
    channel: "email",
    email: "talent@sablehealth.example",
    requirements: ["Flutter", "Accessibility"],
    daysAgo: 42,
    versions: [
      {
        subject: "Mobile Developer: Sam Okello",
        body: "Hi Nadia,\n\nAn accessible patient app is a great problem to work on. I've built Flutter screens and the API behind them, and I test with screen readers as I go.\n\nMy CV is attached.\n\nSam",
        fit: 66,
        reasons: ["+ Flutter", "- No accessibility work in profile"],
        daysAgo: 42,
      },
    ],
    path: [
      { to: "sent", daysAgo: 42 },
      { to: "rejected", daysAgo: 30 },
    ],
  },
  {
    role: "TypeScript Engineer",
    company: "Pinecrest Data",
    contact: "Ivan Petrov",
    channel: "linkedin_message",
    requirements: ["TypeScript", "Postgres"],
    daysAgo: 49,
    versions: [
      {
        body: "Hi Ivan,\n\nPinecrest's data platform looks like a great fit for my TypeScript and Postgres work. Could we set up a short call?\n\nSam",
        fit: 75,
        reasons: ["+ TypeScript and Postgres"],
        daysAgo: 49,
      },
    ],
    path: [
      { to: "sent", daysAgo: 49 },
      { to: "no_reply", daysAgo: 35 },
    ],
  },
  {
    role: "Flutter Developer",
    company: "Bluebird Health",
    contact: "Ruth Abebe",
    channel: "upwork",
    daysAgo: 1,
    versions: [
      {
        body: "Hi Ruth,\n\nI saw the Flutter Developer role at Bluebird Health. I build Flutter products end to end, including the Node.js API behind Tidewater's booking app.\n\nWould a short call this week work?\n\nSam",
        fit: 74,
        reasons: ["+ Flutter booking app at Tidewater Apps", "- No health product in profile"],
        daysAgo: 1,
      },
    ],
    path: [{ to: "sent", daysAgo: 1 }],
  },
  {
    role: "Senior TypeScript Engineer",
    company: "Quartz Analytics",
    contact: "Marco Rossi",
    email: "jobs@quartz.example",
    channel: "email",
    daysAgo: 3,
    versions: [
      {
        subject: "Senior TypeScript Engineer: Sam Okello",
        body: "Hi Marco,\n\nI saw the Senior TypeScript Engineer role at Quartz Analytics. I build TypeScript products end to end, including the Node.js API behind Tidewater's booking app.\n\nWould a short call this week work?\n\nSam",
        fit: 82,
        reasons: ["+ TypeScript and Postgres", "+ RAG features"],
        daysAgo: 3,
      },
    ],
    path: [
      { to: "sent", daysAgo: 3 },
      { to: "replied", daysAgo: 1 },
    ],
  },
  {
    role: "Mobile Lead",
    company: "Ember Fitness",
    contact: "Hana Kim",
    channel: "linkedin_message",
    daysAgo: 5,
    versions: [
      {
        body: "Hi Hana,\n\nI saw the Mobile Lead role at Ember Fitness. I build Flutter products end to end, including the Node.js API behind Tidewater's booking app.\n\nWould a short call this week work?\n\nSam",
        fit: 68,
        reasons: ["+ Flutter and React Native", "- No lead role in profile"],
        daysAgo: 5,
      },
    ],
    path: [{ to: "sent", daysAgo: 5 }],
  },
  {
    role: "AI Engineer",
    company: "Ridgeline Legal",
    contact: "Peter Walsh",
    email: "jobs@ridgeline.example",
    channel: "email",
    daysAgo: 6,
    versions: [
      {
        subject: "AI Engineer: Sam Okello",
        body: "Hi Peter,\n\nI saw the AI Engineer role at Ridgeline Legal. I build TypeScript products end to end, including the Node.js API behind Tidewater's booking app.\n\nWould a short call this week work?\n\nSam",
        fit: 80,
        reasons: ["+ RAG with tool calling", "- No legal work in profile"],
        daysAgo: 6,
      },
    ],
    path: [
      { to: "sent", daysAgo: 6 },
      { to: "rejected", daysAgo: 2 },
    ],
  },
  {
    role: "Full-stack Engineer",
    company: "Tandem Travel",
    contact: "Leila Haddad",
    channel: "upwork",
    daysAgo: 8,
    versions: [
      {
        body: "Hi Leila,\n\nI saw the Full-stack Engineer role at Tandem Travel. I build TypeScript products end to end, including the Node.js API behind Tidewater's booking app.\n\nWould a short call this week work?\n\nSam",
        fit: 78,
        reasons: ["+ Next.js and Postgres", "+ Booking flows"],
        daysAgo: 8,
      },
    ],
    path: [
      { to: "sent", daysAgo: 8 },
      { to: "replied", daysAgo: 4 },
    ],
  },
  {
    role: "React Native Engineer",
    company: "Mosaic Learning",
    contact: "Ben Carter",
    channel: "chat",
    daysAgo: 10,
    versions: [
      {
        body: "Hi Ben,\n\nI saw the React Native Engineer role at Mosaic Learning. I build TypeScript products end to end, including the Node.js API behind Tidewater's booking app.\n\nWould a short call this week work?\n\nSam",
        fit: 73,
        reasons: ["+ React Native"],
        daysAgo: 10,
      },
    ],
    path: [
      { to: "sent", daysAgo: 10 },
      { to: "no_reply", daysAgo: 2 },
    ],
  },
  {
    role: "Node.js Engineer",
    company: "Granite Freight",
    contact: "Aisha Bello",
    email: "jobs@granite.example",
    channel: "email",
    daysAgo: 13,
    versions: [
      {
        subject: "Node.js Engineer: Sam Okello",
        body: "Hi Aisha,\n\nI saw the Node.js Engineer role at Granite Freight. I build TypeScript products end to end, including the Node.js API behind Tidewater's booking app.\n\nWould a short call this week work?\n\nSam",
        fit: 76,
        reasons: ["+ Node.js APIs on Postgres"],
        daysAgo: 13,
      },
    ],
    path: [
      { to: "sent", daysAgo: 13 },
      { to: "replied", daysAgo: 9 },
      { to: "interview", daysAgo: 6 },
    ],
  },
  {
    role: "Flutter Engineer",
    company: "Lighthouse Bank",
    contact: "Yusuf Ali",
    channel: "linkedin_message",
    daysAgo: 15,
    versions: [
      {
        body: "Hi Yusuf,\n\nI saw the Flutter Engineer role at Lighthouse Bank. I build Flutter products end to end, including the Node.js API behind Tidewater's booking app.\n\nWould a short call this week work?\n\nSam",
        fit: 70,
        reasons: ["+ Flutter", "- No banking work in profile"],
        daysAgo: 15,
      },
    ],
    path: [
      { to: "sent", daysAgo: 15 },
      { to: "no_reply", daysAgo: 3 },
    ],
  },
  {
    role: "AI Product Developer",
    company: "Nimbus CRM",
    contact: "Sara Lind",
    channel: "upwork",
    daysAgo: 18,
    versions: [
      {
        body: "Hi Sara,\n\nI saw the AI Product Developer role at Nimbus CRM. I build TypeScript products end to end, including the Node.js API behind Tidewater's booking app.\n\nWould a short call this week work?\n\nSam",
        fit: 83,
        reasons: ["+ LLM features in TypeScript", "+ Evaluation sets"],
        daysAgo: 18,
      },
    ],
    path: [
      { to: "sent", daysAgo: 18 },
      { to: "replied", daysAgo: 15 },
    ],
  },
];

function extraction(demo: DemoJob): JobExtraction {
  return testJob({
    input_kind: demo.kind ?? "job_post",
    role: sure(demo.role),
    company: sure(demo.company),
    contact_name: sure(demo.contact),
    contact_email: sure(demo.email ?? null),
    channel: demo.channel,
    context: demo.context ?? null,
    requirements: demo.requirements ?? [],
    asks: demo.asks ?? [],
    codes: (demo.codes ?? []).map((c) => ({ ...c, confidence: 1 })),
    budget_text: null,
    first_line_instruction: demo.codes?.[0]?.instruction ?? null,
  });
}

function draft(demo: DemoJob, version: Version): StoredDraft {
  return {
    kind: version.kind ?? "application",
    channel: version.channel ?? demo.channel,
    content: {
      plan: { proof_ids: [], must_include: [], tone: "friendly" },
      subject: version.subject ?? null,
      body: version.body,
      form_answers: [],
      claims: [],
      gaps: version.gaps ?? [],
      fit_score: version.fit ?? null,
      fit_reasons: version.reasons ?? [],
    },
    opening: version.body.split("\n")[0] ?? "",
    instruction: version.instruction,
    unresolved: [],
    quality: quality(version.fixed),
  };
}

export const DEMO_COST_THIS_MONTH = 0.14;

export async function demoRepository(now = new Date()): Promise<MemoryRepository> {
  let clock = now;
  const repo = new MemoryRepository(() => clock);
  // A time on the given day. Times later than now are moved to a few minutes ago, in order.
  const at = (daysAgo: number, hour: number) => {
    const date = new Date(now.getTime() - daysAgo * DAY);
    date.setUTCHours(hour, 0, 0, 0);
    return date > now ? new Date(now.getTime() - (24 - hour) * 60_000) : date;
  };

  // Oldest first, so the newest application is listed on top.
  for (const demo of [...JOBS].sort((a, b) => b.daysAgo - a.daysAgo)) {
    clock = at(demo.daysAgo, 9);
    const record = await repo.createJob(extraction(demo), demo.request);
    for (const [i, version] of demo.versions.entries()) {
      clock = at(version.daysAgo, 9 + i);
      await repo.addDraft(record.id, draft(demo, version));
    }
    for (const step of demo.path) {
      clock = at(step.daysAgo, 14);
      const sentAt = step.to === "sent" ? clock : undefined;
      await repo.updateJob(record.id, {
        status: step.to,
        ...(sentAt ? { sentAt } : {}),
        followupDueAt: step.to === "sent" ? new Date(clock.getTime() + 5 * DAY) : null,
      });
    }
  }
  clock = now;
  await repo.updateSettings({ timezone: "Africa/Nairobi" });
  await repo.recordAiCall({
    jobId: null,
    stage: "draft",
    model: "demo",
    inputTokens: 0,
    outputTokens: 0,
    costUsd: DEMO_COST_THIS_MONTH,
  });
  return repo;
}

// In demo mode there is no bot, so a ready follow-up is added straight to the application.
export async function demoFollowUp(repo: MemoryRepository, id: string): Promise<void> {
  const record = await repo.getJob(id);
  if (!record) return;
  const name = record.job.contact_name.value?.split(" ")[0];
  const role = record.job.role.value ?? "the role";
  await repo.addDraft(id, {
    kind: "followup",
    channel: record.drafts.at(-1)?.channel ?? record.job.channel,
    content: {
      plan: { proof_ids: [], must_include: [], tone: "friendly" },
      subject: null,
      body: `Hi${name ? ` ${name}` : ""},\n\nJust following up on my message about ${role}. I'm still keen and happy to share more about my work. Is it still open?\n\nSam`,
      form_answers: [],
      claims: [],
      gaps: [],
      fit_score: null,
      fit_reasons: [],
    },
    opening: "",
    unresolved: [],
    quality: quality(),
  });
}
