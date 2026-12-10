// Fills a local account with made-up applications so every screen has something to show.
// Local only: it refuses any Supabase URL that is not on this machine.
//
//   pnpm --filter @applyvue/web seed:demo you@example.test
//
// Needs SUPABASE_V1_URL and SUPABASE_V1_SECRET_KEY for the local stack (`supabase status`).

import { createV1Db } from "@applyvue/db/v1/client";

const url = process.env.SUPABASE_V1_URL ?? "";
const key = process.env.SUPABASE_V1_SECRET_KEY ?? "";
const email = process.argv[2];
if (!/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(url)) {
  throw new Error("seed-demo only runs against a local Supabase (http://127.0.0.1:<port>).");
}
if (!key || !email)
  throw new Error("usage: seed-demo <email>, with SUPABASE_V1_URL and SUPABASE_V1_SECRET_KEY set");

const db = createV1Db(url, key);
const DAY = 86_400_000;
const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString();

const { data: users, error: usersError } = await db.auth.admin.listUsers();
if (usersError) throw usersError;
const user = users.users.find((u) => u.email === email);
if (!user) throw new Error(`no user ${email}: sign in once first`);
const { data: member, error: memberError } = await db
  .from("members")
  .select("workspace_id")
  .eq("user_id", user.id)
  .single();
if (memberError) throw memberError;
const ws = member.workspace_id;

// Start clean: applications, drafts, follow-ups and history go with their jobs.
await db.from("jobs").delete().eq("workspace_id", ws);

type Seed = {
  title: string | null;
  company: string | null;
  channel: string;
  stage: "drafted" | "sent" | "viewed" | "replied" | "interview" | "won" | "lost";
  lost?: string;
  days: number;
  fit: number | null;
  versions?: number;
  kind?: "application" | "message";
  contact?: string;
  body: string;
};

const SEEDS: Seed[] = [
  {
    title: "Flutter developer for a fitness app",
    company: "Northwind Health",
    channel: "upwork",
    stage: "drafted",
    days: 0,
    fit: 86,
    versions: 2,
    body: "Hi,\n\nI build Flutter apps with Riverpod and Firebase, and I shipped a habit tracker with offline sync last year. Your brief mentions workout plans that keep working without signal, which is the part I enjoy most.\n\nI can start this week.",
  },
  {
    title: "React Native contractor",
    company: "Fable Labs",
    channel: "email",
    stage: "sent",
    days: 2,
    fit: 74,
    body: "Hello Maya,\n\nI saw your post about the React Native role. I have built two production apps in React Native and can share them on a call.",
  },
  {
    title: "Mobile lead, part time",
    company: "Kestrel",
    channel: "linkedin_message",
    stage: "sent",
    days: 6,
    fit: 68,
    body: "Hi Sam, thanks for sharing the role. I have led two small mobile teams and would like to hear more.",
  },
  {
    title: "Fix iOS build for a Flutter app",
    company: null,
    channel: "upwork",
    stage: "viewed",
    days: 4,
    fit: 91,
    body: "Hi,\n\nThe Xcode error in your screenshot usually comes from a Pod version mismatch. I can fix it today and explain the cause.",
  },
  {
    title: "Backend for a booking app",
    company: "Harbor & Co",
    channel: "email",
    stage: "replied",
    days: 9,
    fit: 62,
    body: "Hello,\n\nI read your post about the booking backend. I work with Node and Postgres every day.",
  },
  {
    title: "Senior Flutter engineer",
    company: "Lumen",
    channel: "form",
    stage: "interview",
    days: 14,
    fit: 88,
    versions: 3,
    body: "I have five years with Flutter and shipped apps used by 40,000 people.",
  },
  {
    title: "Dart package maintainer",
    company: "OpenBench",
    channel: "email",
    stage: "won",
    days: 30,
    fit: 80,
    body: "Hi,\n\nI would like to help maintain the package. I fixed two issues in it last month.",
  },
  {
    title: "Kotlin Android developer",
    company: "Grid",
    channel: "upwork",
    stage: "lost",
    lost: "no_reply",
    days: 25,
    fit: 55,
    body: "Hi,\n\nI can help with the Android app, mainly in Kotlin and Jetpack Compose.",
  },
  {
    title: "App store screenshots",
    company: "Pinecone",
    channel: "chat",
    stage: "lost",
    lost: "rejected",
    days: 18,
    fit: 40,
    body: "Hi, I can design and export the screenshots in all sizes.",
  },
  {
    title: null,
    company: null,
    channel: "linkedin_note",
    stage: "sent",
    days: 1,
    fit: null,
    kind: "message",
    contact: "Dana Okafor",
    body: "Hi Dana, I enjoyed your talk on offline-first apps. Would be glad to connect.",
  },
];

for (const seed of SEEDS) {
  const created = ago(seed.days);
  const { data: job, error: jobError } = await db
    .from("jobs")
    .insert({
      workspace_id: ws,
      source: "telegram",
      title: seed.title,
      company: seed.company,
      created_at: created,
      extraction: {
        kind: seed.kind ?? "application",
        contact: seed.contact ?? null,
        email: seed.channel === "email" ? "hiring@example.test" : null,
        link: seed.channel === "upwork" ? "https://www.upwork.com/jobs/~demo" : null,
        requirements: ["Flutter", "Firebase", "CI"].slice(0, (seed.days % 3) + 1),
        codes:
          seed.days === 0
            ? [{ value: "BLUE-HERON", instruction: "Start the proposal with this word" }]
            : [],
        context: null,
      },
    })
    .select("id")
    .single();
  if (jobError) throw jobError;

  if (seed.fit !== null) {
    await db.from("fit_checks").insert({
      workspace_id: ws,
      job_id: job.id,
      score: seed.fit,
      verdict: seed.fit >= 70 ? "apply" : seed.fit >= 50 ? "maybe" : "skip",
      reasons: [
        "+ Flutter matches your main skill",
        "+ Similar app in your portfolio",
        "- Budget not stated",
      ],
    });
  }

  const sent = seed.stage === "drafted" ? null : ago(seed.days - 0.5);
  const { data: app, error: appError } = await db
    .from("applications")
    .insert({
      workspace_id: ws,
      job_id: job.id,
      stage: seed.stage,
      lost_reason: seed.lost ?? null,
      sent_at: sent,
      created_at: created,
    })
    .select("id")
    .single();
  if (appError) throw appError;

  for (let v = 1; v <= (seed.versions ?? 1); v++) {
    await db.from("drafts").insert({
      workspace_id: ws,
      application_id: app.id,
      version: v,
      kind: seed.kind === "message" ? "general" : "application",
      channel: seed.channel,
      instruction: v > 1 ? (v === 2 ? "shorter" : "mention the habit tracker") : null,
      created_at: new Date(new Date(created).getTime() + v * 60_000).toISOString(),
      content: {
        label: v > 1 ? `Version ${String(v)}` : "First draft",
        subject: seed.channel === "email" ? `About the ${seed.title ?? "role"}` : null,
        body: v > 1 ? seed.body.split("\n\n").slice(0, 2).join("\n\n") : seed.body,
        answers:
          seed.channel === "upwork"
            ? [
                {
                  question: "Have you used Firebase?",
                  answer: "Yes, Auth, Firestore and Cloud Functions in two shipped apps.",
                },
              ]
            : [],
        gaps:
          seed.days === 0
            ? ["The post asks for years with Riverpod; your profile doesn't say."]
            : [],
        unresolved: [],
      },
      quality: [
        { name: "Facts from your profile only", state: "passed" },
        { name: "Banned phrases", state: v > 1 ? "fixed" : "passed" },
        { name: "Length for the channel", state: "passed" },
        { name: "Asks a question back", state: seed.days % 2 ? "failed" : "passed" },
      ],
    });
  }

  if (sent) {
    await db.from("stage_events").insert({
      workspace_id: ws,
      application_id: app.id,
      from_stage: "drafted",
      to_stage: "sent",
      at: sent,
    });
    if (seed.stage !== "sent") {
      await db.from("stage_events").insert({
        workspace_id: ws,
        application_id: app.id,
        from_stage: "sent",
        to_stage: seed.stage,
        at: ago(Math.max(seed.days - 2, 0)),
      });
    }
    const open = seed.stage === "sent" || seed.stage === "viewed";
    await db.from("followups").insert(
      [2, 5, 10].map((d, i) => ({
        workspace_id: ws,
        application_id: app.id,
        sequence: i + 1,
        due_at: new Date(new Date(sent).getTime() + d * DAY).toISOString(),
        status: open ? ("scheduled" as const) : ("cancelled" as const),
      })),
    );
  }
}

await db.from("ai_runs").insert(
  SEEDS.map((_, i) => ({
    workspace_id: ws,
    task: i % 2 ? "draft" : "extract",
    model: "demo-model",
    latency_ms: 1800,
    status: "ok",
    cost_micro_usd: 4200,
  })),
);

console.log(`seeded ${String(SEEDS.length)} applications for ${email}`);
