// The public demo's account and content (M7 step 5, D88). Everything here is made up: a
// freelancer called Maya Lindqvist with five projects, 25 applications and three deal packs, one
// of them signed by both sides. The worker rebuilds it every hour; /demo builds it on first use.
import { createHash, randomBytes } from "node:crypto";
import { contractTemplate } from "@applyvue/core/deal/contract";
import { dealSchema, type Deal } from "@applyvue/core/deal/deal";
import { budgetTemplate, timelineTemplate, type DealDoc } from "@applyvue/core/deal/document";
import { dealToJson } from "@applyvue/core/deal/starter";
import { newBlockId } from "@applyvue/core/documents";
import { CONSENT_TEXT, signedPacket } from "@applyvue/core/deal/sign";
import { titleFor } from "@applyvue/core/deal/signed";
import type { V1Db } from "./client.js";

/** The demo account's address. `.test` never receives mail, and the demo sends none anyway. */
export const DEMO_EMAIL = "demo@applyvue.test";

const DAY = 86_400_000;
const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString();
const isoDay = (days: number) => new Date(Date.now() + days * DAY).toISOString().slice(0, 10);
const must = <T>(
  r: { data: T; error: { message: string } | null },
  what: string,
): NonNullable<T> => {
  if (r.error || r.data === null || r.data === undefined)
    throw new Error(`demo: ${what}: ${r.error?.message ?? "no row"}`);
  return r.data;
};

/** The demo user's id, made on first use, with any authenticator app a visitor added removed. */
export async function ensureDemoUser(db: V1Db): Promise<string> {
  const { data, error } = await db.auth.admin.listUsers({ perPage: 1000 });
  if (error) throw error;
  let user = data.users.find((u) => u.email === DEMO_EMAIL);
  if (!user) {
    const made = await db.auth.admin.createUser({
      email: DEMO_EMAIL,
      email_confirm: true,
      app_metadata: { demo: true },
      user_metadata: { full_name: "Maya Lindqvist" },
    });
    if (made.error) throw made.error;
    user = made.data.user;
  }
  const factors = await db.auth.admin.mfa.listFactors({ userId: user.id });
  for (const f of factors.data?.factors ?? []) {
    await db.auth.admin.mfa.deleteFactor({ id: f.id, userId: user.id });
  }
  return user.id;
}

/** The demo workspace id, or null when it is missing or empty (then it needs a reset). */
export async function demoWorkspace(db: V1Db, userId: string): Promise<string | null> {
  const { data } = await db
    .from("members")
    .select("workspace_id, workspaces!inner(is_demo)")
    .eq("user_id", userId)
    .maybeSingle();
  if (!data?.workspaces.is_demo) return null;
  const { count } = await db
    .from("applications")
    .select("id", { count: "exact", head: true })
    .eq("workspace_id", data.workspace_id);
  return count ? data.workspace_id : null;
}

/** Throws away the demo workspace and builds it again. Returns the new workspace id. */
export async function resetDemo(db: V1Db): Promise<string> {
  const userId = await ensureDemoUser(db);
  const ws: string = must(
    await db.rpc("reset_demo_workspace", { p_user: userId }),
    "reset workspace",
  );
  await seedLibrary(db, ws);
  const apps = await seedApplications(db, ws);
  await seedDeals(db, ws, userId, apps);
  await seedExtras(db, ws, apps);
  return ws;
}

const FACTS: [section: string, label: string, value: string][] = [
  ["identity", "Name", "Maya Lindqvist"],
  ["identity", "Based in", "Gothenburg, Sweden; works with clients in Europe and the US"],
  ["skills", "Main", "Flutter and Dart, six years"],
  ["skills", "Backend", "Firebase (Auth, Firestore, Functions), Supabase, REST APIs"],
  ["skills", "State", "Riverpod and Bloc"],
  ["skills", "Delivery", "CI/CD with GitHub Actions and Codemagic, App Store and Play releases"],
  ["experience", "Freelance", "Independent mobile developer since 2021, 30+ shipped projects"],
  ["experience", "Before", "Mobile developer at a Nordic fintech for three years"],
  ["rates", "Hourly", "$65 an hour"],
  ["rates", "Minimum project", "$3,000"],
  ["links", "Portfolio", "https://lindqvist.example"],
];

const PROJECTS = [
  {
    key: "physio-booking",
    title: "Booking app for a physio clinic chain",
    client: "Harbor Clinics",
    role: "Sole developer",
    period: "2025",
    built:
      "Flutter app for iOS and Android with online booking, reminders and payments, plus a small admin panel for front desks.",
    result: "No-shows fell by 31% in the first three months; 12,000 bookings a month.",
    stack: ["Flutter", "Firebase", "Stripe"],
    tags: ["health", "booking"],
  },
  {
    key: "habit-tracker",
    title: "Habit tracker with streaks and widgets",
    client: "Own product",
    role: "Design and development",
    period: "2024",
    built: "Offline-first habit tracker with home screen widgets and a weekly review.",
    result: "4.8 stars from 2,300 ratings; featured in the Swedish App Store.",
    stack: ["Flutter", "Riverpod", "SQLite"],
    tags: ["consumer", "widgets"],
  },
  {
    key: "fleet-inspections",
    title: "Vehicle inspection app for a delivery fleet",
    client: "Nordvik Logistics",
    role: "Lead developer, team of two",
    period: "2023 to 2024",
    built:
      "Checklists with photos that work without signal, synced to a dashboard when back online.",
    result: "Inspection time cut from 15 to 6 minutes per van across 240 vehicles.",
    stack: ["Flutter", "Supabase", "Bloc"],
    tags: ["offline", "logistics"],
  },
  {
    key: "meal-planner",
    title: "Meal planner redesign",
    client: "Forkful",
    role: "Flutter developer",
    period: "2023",
    built: "Rebuilt the planner and shopping list screens and moved the app to null safety.",
    result: "Crash-free sessions up from 96.1% to 99.7%; week-one retention up 9 points.",
    stack: ["Flutter", "Firebase", "Figma"],
    tags: ["consumer", "refactor"],
  },
  {
    key: "ci-pipeline",
    title: "Release pipeline for a fintech app",
    client: "Nordic fintech (employer)",
    role: "Mobile developer",
    period: "2020 to 2021",
    built: "Automated builds, tests and store releases with signed artefacts and staged rollouts.",
    result: "Releases went from a two-day manual process to one click, weekly.",
    stack: ["GitHub Actions", "Fastlane", "Dart"],
    tags: ["ci", "fintech"],
  },
];

async function seedLibrary(db: V1Db, ws: string) {
  must(
    await db
      .from("profile_facts")
      .insert(
        FACTS.map(([section, label, value], i) => ({
          workspace_id: ws,
          key: `${section}.${String(i + 1)}`,
          section,
          label,
          value,
          status: "ready" as const,
          position: i,
        })),
      )
      .select("id"),
    "facts",
  );
  must(
    await db
      .from("portfolio_items")
      .insert(
        PROJECTS.map((p, i) => ({
          workspace_id: ws,
          key: p.key,
          title: p.title,
          client: p.client,
          role: p.role,
          period: p.period,
          built: p.built,
          result: p.result,
          stack: p.stack,
          tags: p.tags,
          status: "ready" as const,
          position: i,
        })),
      )
      .select("id"),
    "projects",
  );
  must(
    await db
      .from("brand_kits")
      .insert({ workspace_id: ws, accent: "#2F6FDB" })
      .select("workspace_id"),
    "brand",
  );
}

type Stage = "drafted" | "sent" | "viewed" | "replied" | "interview" | "won" | "lost";
type Seed = [
  title: string,
  company: string | null,
  channel: string,
  stage: Stage,
  days: number,
  fit: number | null,
  lost?: string,
];

// 25 applications across every stage and channel, newest first.
const SEEDS: Seed[] = [
  ["Flutter developer for a fitness app", "Pulsewise", "upwork", "drafted", 0, 88],
  ["Firebase expert to fix sync bugs", null, "upwork", "drafted", 0, 81],
  ["Senior Flutter engineer, contract", "Lumen Health", "email", "drafted", 1, 84],
  ["React Native to Flutter migration", "Tandem", "linkedin_message", "sent", 1, 77],
  ["Widget for a weather app", "Skylark", "upwork", "sent", 2, 72],
  ["Offline-first field app", "Terrana", "email", "sent", 3, 90],
  ["App store release help", null, "chat", "sent", 4, 65],
  ["Mobile lead, part time", "Kestrel", "linkedin_note", "sent", 5, 70],
  ["Fix iOS build for a Flutter app", null, "upwork", "viewed", 3, 93],
  ["Booking flow for a salon chain", "Atelier Nine", "email", "viewed", 6, 86],
  ["Flutter tutor for a small team", "Brightside", "form", "viewed", 8, 58],
  ["Meal planner redesign, phase two", "Forkful", "email", "replied", 9, 89],
  ["Push notifications and deep links", "Parcelo", "upwork", "replied", 11, 76],
  ["Dashboard app for fleet managers", "Nordvik Logistics", "email", "replied", 12, 91],
  ["Habit tracker MVP", "Stride Labs", "linkedin_message", "interview", 13, 87],
  ["Senior Flutter engineer", "Lumen", "form", "interview", 15, 85],
  ["Booking app for a physio clinic", "Harbor Clinics", "email", "won", 20, 95],
  ["Dart package maintainer", "OpenBench", "email", "won", 32, 80],
  ["CI pipeline for a mobile team", "Ledgerly", "upwork", "won", 40, 83],
  ["Kotlin Android developer", "Grid", "upwork", "lost", 22, 52, "no_reply"],
  ["App store screenshots", "Pinecone", "chat", "lost", 18, 41, "rejected"],
  ["Unity game port", "Hexfall", "upwork", "lost", 26, 30, "rejected"],
  ["Flutter web admin panel", "Quill", "email", "lost", 28, 74, "budget"],
  ["Telehealth video app", "Caremesh", "linkedin_message", "lost", 35, 79, "no_reply"],
  ["Loyalty card app", "Bean & Co", "form", "lost", 38, 66, "rejected"],
];

const body = (title: string, company: string | null, fit: number | null) =>
  [
    `Hi${company ? ` ${company} team` : ""},`,
    `I read your post about the ${title.toLowerCase()}. I build Flutter apps with Firebase and have shipped 30+ of them, including a booking app for a physio chain where no-shows fell by 31%.`,
    fit && fit >= 80
      ? "Your list lines up closely with work I have done: offline data, clean state with Riverpod, and releases through CI so updates ship weekly."
      : "I have not done exactly this before, but the core pieces (Flutter UI, Firebase data, store releases) are what I do every week.",
    "Could you share what you have today, and the date you would like a first version by?",
    "Maya",
  ].join("\n\n");

async function seedApplications(db: V1Db, ws: string): Promise<Map<string, string>> {
  const apps = new Map<string, string>();
  for (const [title, company, channel, stage, days, fit, lost] of SEEDS) {
    const created = ago(days + 0.2);
    const job = must(
      await db
        .from("jobs")
        .insert({
          workspace_id: ws,
          source: "web_text",
          title,
          company,
          created_at: created,
          extraction: {
            kind: "application",
            email: channel === "email" ? "hiring@example.test" : null,
            link: channel === "upwork" ? "https://www.upwork.com/jobs/~demo" : null,
            requirements: ["Flutter", "Firebase", "App Store releases"],
            codes: [],
            context: null,
          },
        })
        .select("id")
        .single(),
      "job",
    );
    if (fit !== null) {
      await db
        .from("fit_checks")
        .insert({
          workspace_id: ws,
          job_id: job.id,
          score: fit,
          verdict: fit >= 70 ? "apply" : fit >= 50 ? "maybe" : "skip",
          reasons:
            fit >= 70
              ? [
                  "+ Flutter and Firebase match your main skills",
                  "+ Similar project in your library",
                ]
              : ["+ Flutter matches", "- Asks for skills your library does not show"],
        })
        .throwOnError();
    }
    const sent = stage === "drafted" ? null : ago(days);
    const app = must(
      await db
        .from("applications")
        .insert({
          workspace_id: ws,
          job_id: job.id,
          stage,
          lost_reason: lost ?? null,
          sent_at: sent,
          created_at: created,
        })
        .select("id")
        .single(),
      "application",
    );
    apps.set(title, app.id);
    await db
      .from("drafts")
      .insert({
        workspace_id: ws,
        application_id: app.id,
        version: 1,
        kind: "application",
        channel,
        created_at: created,
        content: {
          label: "First draft",
          subject: channel === "email" ? `About the ${title}` : null,
          body: body(title, company, fit),
          gaps: [],
          unresolved: [],
        },
        quality: [
          { name: "Facts from your profile only", state: "passed" },
          { name: "Banned phrases", state: "passed" },
          { name: "Length for the channel", state: "passed" },
        ],
      })
      .throwOnError();
    if (!sent) continue;
    const events = [{ from_stage: "drafted", to_stage: "sent", at: sent }];
    if (stage !== "sent") {
      events.push({ from_stage: "sent", to_stage: stage, at: ago(Math.max(days - 2, 0)) });
    }
    await db
      .from("stage_events")
      .insert(
        events.map((e) => ({
          workspace_id: ws,
          application_id: app.id,
          ...e,
        })) as never,
      )
      .throwOnError();
    const open = stage === "sent" || stage === "viewed";
    await db
      .from("followups")
      .insert(
        [2, 5, 10].map((d, i) => ({
          workspace_id: ws,
          application_id: app.id,
          sequence: i + 1,
          due_at: new Date(new Date(sent).getTime() + d * DAY).toISOString(),
          status: open ? ("scheduled" as const) : ("cancelled" as const),
        })),
      )
      .throwOnError();
  }
  return apps;
}

const newId = newBlockId;

function demoDeal(client: string, company: string, overrides: Partial<Deal> = {}): Deal {
  return dealSchema.parse({
    currency: "USD",
    client: { name: client, company },
    items: [
      { id: "i1", label: "App for iOS and Android", quantityMilli: 1000, unitPrice: 520_000n },
      { id: "i2", label: "Admin panel", quantityMilli: 24_000, unitPrice: 6_500n },
      {
        id: "a1",
        label: "Push notifications",
        quantityMilli: 1000,
        unitPrice: 60_000n,
        optional: true,
        selected: false,
      },
      {
        id: "a2",
        label: "Three months of support",
        quantityMilli: 3000,
        unitPrice: 40_000n,
        optional: true,
        selected: false,
      },
    ],
    deposit: { kind: "percent", bp: 3000 },
    schedule: [
      { id: "p1", label: "Deposit", bp: 3000, due: { kind: "on_signing" } },
      { id: "p2", label: "Beta", bp: 4000, due: { kind: "on_milestone", milestoneId: "m1" } },
      { id: "p3", label: "Launch", bp: 3000, due: { kind: "on_milestone", milestoneId: "m2" } },
    ],
    milestones: [
      { id: "m1", title: "Beta", durationDays: 25, reviewDays: 3 },
      { id: "m2", title: "Launch", durationDays: 10, reviewDays: 2, dependsOn: ["m1"] },
    ],
    startDate: isoDay(7),
    deadline: isoDay(60),
    terms: {
      providerName: "Maya Lindqvist",
      governingLaw: "Sweden",
      paymentDays: 14,
      revisionRounds: 2,
      hourlyRate: 6500n,
    },
    payment: { instructions: "Bank transfer. Details are on each invoice (demo)." },
    ...overrides,
  });
}

async function startPack(
  db: V1Db,
  ws: string,
  applicationId: string,
  deal: Deal,
  docs: Record<"budget" | "timeline" | "contract", DealDoc>,
  theme: "studio" | "coast" | "plain",
) {
  const pack = must(
    await db
      .from("deal_packs")
      .insert({
        workspace_id: ws,
        application_id: applicationId,
        data: dealToJson(deal) as never,
        theme,
      })
      .select("id")
      .single(),
    "deal pack",
  );
  await db
    .from("deal_pack_versions")
    .insert({
      workspace_id: ws,
      deal_pack_id: pack.id,
      version: 1,
      source: "start",
      theme,
      data: dealToJson(deal) as never,
    })
    .throwOnError();
  must(
    await db
      .from("documents")
      .insert(
        (["budget", "timeline", "contract"] as const).map((kind) => ({
          workspace_id: ws,
          application_id: applicationId,
          kind,
          content: docs[kind] as never,
        })),
      )
      .select("id"),
    "deal documents",
  );
  return pack.id;
}

async function seedDeals(db: V1Db, ws: string, userId: string, apps: Map<string, string>) {
  const docs = () => ({
    budget: budgetTemplate(newId),
    timeline: timelineTemplate(newId),
    contract: contractTemplate("fixed_price", newId),
  });

  // 1. Signed by both: the client accepted with one add-on, then both signed.
  const wonId = apps.get("Booking app for a physio clinic");
  const shareId = apps.get("Habit tracker MVP");
  const draftId = apps.get("Meal planner redesign, phase two");
  if (!wonId || !shareId || !draftId) throw new Error("demo: deal applications missing");

  const signedDeal = demoDeal("Mara Ortiz", "Harbor Clinics", { startDate: isoDay(-10) });
  const signedDocs = docs();
  const signedPack = await startPack(db, ws, wonId, signedDeal, signedDocs, "studio");
  const addons = ["a1"];
  const html = signedPacket({
    deal: signedDeal,
    addons,
    documents: (["budget", "timeline", "contract"] as const).map((kind) => ({
      kind,
      content: signedDocs[kind],
    })),
    theme: "studio",
    title: titleFor("Booking app for a physio clinic", "Harbor Clinics"),
  });
  const signedLink = await dealLink(db, ws, wonId, userId);
  const send = must(
    await db
      .from("deal_sends")
      .insert({
        workspace_id: ws,
        application_id: wonId,
        deal_pack_id: signedPack,
        share_link_id: signedLink,
        n: 1,
        theme: "studio",
        data: dealToJson(signedDeal) as never,
        documents: signedDocs as never,
        client_addons: addons,
        accepted_at: ago(12),
        accepted_name: "Mara Ortiz",
        accepted_addons: addons,
        created_by: userId,
        created_at: ago(14),
        signed_html: html,
        signed_hash: `\\x${createHash("sha256").update(html, "utf8").digest("hex")}`,
        frozen_at: ago(12),
        completed_at: ago(11),
        deposit_received_at: ago(10),
        deposit_received_by: userId,
        // The worker makes the PDF (no email: demo mail is dropped, and copies count as sent).
        pdf_status: "pending",
        pdf_updated_at: ago(11),
        copies_sent_at: ago(11),
      })
      .select("id")
      .single(),
    "signed send",
  );
  await db
    .from("deal_signatures")
    .insert([
      {
        workspace_id: ws,
        deal_send_id: send.id,
        party: "client",
        name: "Mara Ortiz",
        email: "mara@harbor.example",
        method: "drawn",
        drawing: "M40 150 L90 60 L130 140 L170 70 L220 150 M260 120 L360 118",
        consent: CONSENT_TEXT,
        code_verified_at: ago(12),
        signed_at: ago(12),
      },
      {
        workspace_id: ws,
        deal_send_id: send.id,
        party: "freelancer",
        name: "Maya Lindqvist",
        email: DEMO_EMAIL,
        method: "typed",
        consent: CONSENT_TEXT,
        user_id: userId,
        signed_at: ago(11),
      },
    ])
    .throwOnError();

  // 2. Shared and waiting on the client.
  const sharedDeal = demoDeal("Jonas Berg", "Stride Labs");
  const sharedDocs = docs();
  const sharedPack = await startPack(db, ws, shareId, sharedDeal, sharedDocs, "coast");
  await db
    .from("deal_sends")
    .insert({
      workspace_id: ws,
      application_id: shareId,
      deal_pack_id: sharedPack,
      share_link_id: await dealLink(db, ws, shareId, userId),
      n: 1,
      theme: "coast",
      data: dealToJson(sharedDeal) as never,
      documents: sharedDocs as never,
      created_by: userId,
      created_at: ago(2),
    })
    .throwOnError();

  // 3. A draft not shared yet, with a smaller scope.
  await startPack(
    db,
    ws,
    draftId,
    demoDeal("Elin Nyström", "Forkful", {
      items: [
        {
          id: "i1",
          label: "Planner screens",
          quantityMilli: 1000,
          unitPrice: 280_000n,
          optional: false,
          selected: true,
        },
        {
          id: "i2",
          label: "Shopping list sync",
          quantityMilli: 1000,
          unitPrice: 140_000n,
          optional: false,
          selected: true,
        },
      ],
    }),
    docs(),
    "plain",
  );
}

/** A deal link nobody holds the token for: the demo shows it as shared without a usable URL. */
async function dealLink(db: V1Db, ws: string, applicationId: string, userId: string) {
  const link = must(
    await db
      .from("share_links")
      .insert({
        workspace_id: ws,
        application_id: applicationId,
        kind: "deal",
        scope: "comment",
        token_hash: `\\x${randomBytes(32).toString("hex")}`,
        created_by: userId,
      })
      .select("id")
      .single(),
    "deal link",
  );
  return link.id;
}

async function seedExtras(db: V1Db, ws: string, apps: Map<string, string>) {
  const won = apps.get("Booking app for a physio clinic");
  const viewed = apps.get("Booking flow for a salon chain");
  const shared = apps.get("Habit tracker MVP");
  await db
    .from("notifications")
    .insert([
      {
        workspace_id: ws,
        kind: "deal_signed",
        application_id: won ?? null,
        title: "Harbor Clinics signed the deal",
        created_at: ago(11),
        read_at: ago(10),
      },
      {
        workspace_id: ws,
        kind: "proof_viewed",
        application_id: viewed ?? null,
        title: "Atelier Nine opened your proof page",
        created_at: ago(0.3),
      },
      {
        workspace_id: ws,
        kind: "deal_viewed",
        application_id: shared ?? null,
        title: "Stride Labs opened your deal pack",
        created_at: ago(0.1),
      },
    ])
    .throwOnError();
  await db
    .from("ai_runs")
    .insert(
      SEEDS.map((_, i) => ({
        workspace_id: ws,
        task: i % 2 ? "draft" : "extract",
        model: "demo-model",
        latency_ms: 900 + (i % 5) * 300,
        status: "ok",
        cost_micro_usd: 0,
      })),
    )
    .throwOnError();
}
