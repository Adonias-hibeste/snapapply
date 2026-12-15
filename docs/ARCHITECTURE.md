# Architecture

Status: **proposed**, waiting for the owner's go before milestone 1. Items marked _Decision_ need
an answer first; each becomes an ADR in `docs/adr/` once agreed.

## Goals that shape everything

1. **The live bot keeps working** through every step of the migration.
2. **Business logic is pure and lives in one place** (`packages/core`), so the web app, the bot,
   the worker and later a Flutter app and WhatsApp all call the same use-cases.
3. **Every row belongs to a workspace**, so teams (v3) need no schema change.
4. **The AI proposes, the user decides.** Models return validated operations; nothing changes or
   leaves the app without the user seeing it.
5. **Money, dates and consistency are checked by code, never by a model.**

## System overview

```mermaid
flowchart LR
  subgraph Clients
    W[Web app<br/>Next.js]
    TG[Telegram]
    C[Client browser<br/>/p and /d pages]
    F[Flutter app v3]
  end
  subgraph Apps
    WEB[apps/web<br/>pages, server actions,<br/>/api/v1, SSE]
    BOT[apps/bot<br/>grammY webhook]
    WRK[apps/worker<br/>pg-boss jobs]
  end
  subgraph Packages
    CORE[core<br/>use-cases, money,<br/>schedules, checker]
    AI[ai<br/>tasks, router, prompts]
    ED[editor]
    DOC[documents]
    INT[integrations]
    DB[db]
  end
  PG[(Supabase<br/>Postgres, Auth,<br/>Storage, pgvector)]
  LLM[LLM providers]
  EXT[Gmail, Resend,<br/>Paddle, Telegram API]

  W --> WEB
  C --> WEB
  F --> WEB
  TG --> BOT
  WEB --> CORE
  BOT --> CORE
  WRK --> CORE
  CORE --> DB --> PG
  CORE --> AI --> LLM
  CORE --> INT --> EXT
  WEB --> ED
  CORE --> DOC
  WRK --> DOC
```

Interactive AI edits stream straight from `apps/web` (server-sent events). Anything slow or
retryable (PDF rendering, reminders, emails, embeddings, long drafts started from Telegram) goes
through the queue to `apps/worker`.

## Repository layout

```
apps/
  web/        Next.js App Router: the app, public /p and /d pages, /api/v1, SSE edit streams
  bot/        grammY in webhook mode (today's src/bot moves here)
  worker/     pg-boss consumers: pdf, reminders, ai, email, embeddings, cleanup
packages/
  core/         domain: entities, use-cases, money, scheduling, stage machine, plan limits,
                consistency checker, repository and integration interfaces. No framework imports.
  ai/           provider interface, providers, router, task functions, prompts, schemas,
                edit-operation schema, evals
  editor/       Tiptap extensions, operations to ProseMirror transactions, diff marks,
                AI floating bar logic
  documents/    themes, templates, clause library, variable resolver, HTML renderer,
                PDF (Chromium) and DOCX output
  db/           SQL migrations, RLS policies, pgTAP tests, generated types, repositories, seed
  integrations/ telegram, gmail, resend, paddle, storage, each behind a core interface
  ui/           tokens, Radix + Tailwind components, Storybook
  config/       shared eslint, tsconfig, tailwind preset
docs/           AUDIT, ARCHITECTURE, ROADMAP, SECURITY, adr/
```

**Where today's code goes**

| Today                                                                                     | Moves to                                                         |
| ----------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `src/pipeline/schema.ts`, `channelSpecs.ts`, `checklist.ts`, `quality.ts`, `src/checks/*` | `packages/core` (pure)                                           |
| `src/pipeline/extract*.ts`, `draft*.ts`, `clarify.ts`, `truthCheck.ts`, `src/ai/*`        | `packages/ai` (tasks and prompts)                                |
| `src/profile/*`                                                                           | `packages/core` (facts, style rules) and `packages/db` (storage) |
| `src/db/*`, `supabase/migrations`                                                         | `packages/db`                                                    |
| `src/bot/*`, `src/http/webhookServer.ts`                                                  | `apps/bot`                                                       |
| `src/http/api.ts`, `views.ts`, `auth.ts`                                                  | `apps/web` route handlers over `core` use-cases                  |
| `src/scheduler/followups.ts`                                                              | `apps/worker` (reminder job), logic in `core`                    |
| `web/src/components/*`, `styles.css`                                                      | `packages/ui`                                                    |
| `web/src/pages/*`                                                                         | `apps/web/app/(app)/*`                                           |
| `evals/*`                                                                                 | `packages/ai/evals`                                              |

### How packages are built and used

- `core`, `ai` and `db` compile to `dist/` with `tsc`; production Node imports only `dist`.
- Their `exports` also carry an `@applyvue/source` condition pointing at `src/*.ts`. Typechecking
  (`customConditions`), tests (Vitest) and `tsx` dev scripts use it, so nothing needs building
  first and edits show up at once.
- Imports name the module, not an index: `@applyvue/core/pipeline/schema`.
- `ui` ships source only (`.tsx` and `tokens.css`); the app's bundler compiles it, and Tailwind
  scans it through an `@source` line.
- Shared compiler settings live in `packages/config/tsconfig.base.json`.

### Dependency rules (enforced by `no-restricted-imports` rules in `eslint.config.js`)

- `core` imports nothing from other workspace packages except types it defines itself.
- `ai`, `documents`, `editor`, `db`, `integrations` may import `core`, never each other. Shared
  shapes such as edit operations are defined in `core` for that reason.
- `apps/*` import packages, never another app.
- React and Next.js exist only in `apps/web`, `packages/ui` and `packages/editor`.

## Layers inside a request

```
UI (React) → server action or /api/v1 route → Zod parse → core use-case
           → repository (db) / provider (ai) / integration → Postgres or external API
```

- **Server actions are thin wrappers** over the same use-cases as `/api/v1`. The versioned HTTP
  API exists from day one because the Telegram bot, the worker and the future Flutter app cannot
  call server actions.
- **Every use-case receives an `Actor`** (`{ userId, workspaceId, role }`) and checks access
  itself, on top of RLS.
- Route handlers and components hold no business rules. A rule that appears in two apps is a sign
  it belongs in `core`.

## Tenancy and access

- `workspaces` and `members (workspace_id, user_id, role)`. v1: one member, role `owner`. A
  sign-up trigger creates the user's workspace, membership, profile and settings.
- Every product table has `workspace_id`. Child rows use composite foreign keys
  (`(workspace_id, job_id) references jobs (workspace_id, id)`), so a row can never point at
  another workspace's data even through a bug in server code.
- RLS on every table, through `app.is_member(workspace_id)` and `app.has_role(...)`, both
  `security definer` functions reading `members` for `auth.uid()`.
- **Table privileges match the policies.** A table users may only read has only `select`
  granted, so a forbidden write fails with "permission denied" instead of silently matching zero
  rows. `anon` has no privileges on any table.
- Access levels: read and write (jobs, applications, portfolio, voice, follow-ups…), read and add
  (drafts, stage events, which are never edited in place), read only (flags, AI runs, audit
  events, Telegram message map), and server only (link tokens, processed updates).
- The web app queries as the signed-in user (publishable key plus the user's session), so RLS is
  always in force for app traffic.
- The **secret key** is used by the worker, by the server code that resolves public share
  tokens, and by the bot, which has no user session: it looks up the workspace from the linked
  Telegram chat and every repository call is scoped to that workspace in code.
- Public pages never use anon RLS policies. There are none.
- Schema and tests live in `packages/db/v1/supabase` (`migrations/`, `tests/rls.test.sql`). The
  pgTAP suite checks every table for: other workspaces hidden, no cross-workspace writes, no
  moving rows between workspaces, closed to anonymous visitors, and that every public table is
  listed and has RLS on. CI runs it on every push (`pnpm db:v1:test` locally).
- Not created yet, on purpose: `job_sources` (v1.5 saved sources) and portfolio embeddings
  (the vector size depends on the embedding model chosen in milestone 2).

## Sign-in and account security

- **Sign-in:** email magic link and Google, both through Supabase Auth with PKCE. The link and
  the Google redirect come back to `/auth/callback`, which swaps the one-time code for a session
  on the server. The `next` parameter only accepts same-site paths.
- **Session cookies are `httpOnly`.** Only server code (server components, server actions,
  `proxy.ts`) talks to Supabase Auth, so page scripts cannot read the session. `proxy.ts`
  refreshes the session on every app request; the browser's user agent and address are passed
  on so the session list shows real devices.
- **Two-factor (TOTP)** is optional per user. It is enforced in two places: the web app sends a
  first-step session to `/mfa`, and the database itself (`app.session_meets_mfa()`, called by
  every workspace rule) shows nothing to a first-step session once the user has a verified
  factor. So calling the API directly with only the email link gets nothing.
- **Sessions:** Settings lists where the user is signed in (`list_my_sessions()`), can sign one
  out (`revoke_my_session()`, audited) or all others.
- **Telegram linking:** Settings makes a random 16-byte token, puts it in a
  `t.me/<bot>?start=link_<token>` link, and stores only its SHA-256 (10 minutes, one use, a new
  one replaces the old). The bot redeems it with the secret key
  (`redeem_telegram_link_token()`, audited). One chat links to one account. Until the
  cut-over, a linked chat that is not the owner's gets a short "connected" reply and no
  drafting, because the drafting pipeline still reads the owner's profile.
- **Headers:** `X-Frame-Options: DENY`, `nosniff`, strict referrer, HSTS, no `X-Powered-By`.
  A content security policy comes with milestone 2, when the editor's needs are known.

## Design system

`packages/ui` holds the tokens (`tokens.css`: colours for both themes, type scale, radii, as
Tailwind theme variables) and the shared components (Button, Card, CopyButton, FitRing, Logo,
StateMessage and Skeleton, toasts, motion presets). It ships TypeScript source; the web app
transpiles it and Tailwind scans it for class names.

Storybook (`pnpm storybook`, port 6006) shows every component with a story per state, in dark
and light (toolbar), plus a tokens page. CI builds it, so a broken story fails the check. App
screens stay in `apps/web`; a pattern moves into `packages/ui` once two screens need it.
Accessible primitives for menus, dialogs and popovers come from Radix when the first of them
moves into the package (the command palette and stage menu are the candidates).

## Domain model

Full table list follows section 8 of the brief. The parts that matter for design:

### Money

```ts
type Currency = "USD" | "EUR" | "GBP" | "CAD" | "AUD" | "ETB" | "NGN" | "KES" | "INR" | "PKR";
interface Money {
  amount: bigint;
  currency: Currency;
} // minor units
```

Stored as `bigint` plus `char(3)`. Code: `packages/core/src/deal` (`money.ts`, `pricing.ts`, `timeline.ts`, `checker.ts`). Percentages are basis points (integers). Rounding happens once,
in `core`, with the remainder assigned to the last instalment so schedules always sum exactly.

### Jobs, applications and stages

`jobs` hold the extraction (today's schema plus platform, client country, payment verified,
budget type and range, deliverables). An `application` links a job to drafts, a proof page, an
optional deal pack, follow-ups and the stage history.

Stages: `drafted → sent → viewed → replied → interview → won | lost(reason)`. Transitions live in a
state machine in `core`; events (proof viewed, deal accepted, signed) call the same transition
function, so the board, the bot and webhooks can never disagree.

### Deal pack: one source of truth

```mermaid
erDiagram
  DEAL_PACK ||--o{ LINE_ITEM : has
  DEAL_PACK ||--o{ MILESTONE : has
  DEAL_PACK ||--|| CONTRACT : has
  CONTRACT ||--o{ CLAUSE : has
  DEAL_PACK ||--o{ DOCUMENT : renders
  DOCUMENT ||--o{ DOCUMENT_VERSION : keeps
  MILESTONE ||--o{ PAYMENT_STEP : funds
```

- **Structured data** (client, currency, line items, add-ons, discount, tax, deposit, milestones,
  dependencies, review windows, payment schedule, clause settings) lives in tables.
- **Documents** (proposal, budget, timeline, contract) are ProseMirror JSON with stable block IDs.
  Values are never typed into the text; they are **variable nodes** (`{{budget.total}}`) resolved
  from the structured data at render time. Changing a date changes every document at once.
- Built in M5 step 2 as one JSON object per deal pack rather than tables (D65); variables are
  `variable` and `dataBlock` nodes, rendered by `packages/core/src/deal/render.ts`.
- Contracts (M5 step 4, D67): clauses are `clause` blocks in the contract document, keyed to the
  library in `packages/core/src/deal/contract.ts`; contract values are `deal.terms`.
- Each save writes a `document_versions` row (debounced autosave, plus a named version for every
  AI change). Restore creates a new version; history is never rewritten.
- After signing, the contract version is frozen (PDF hash stored). Any change creates a new
  version that needs both signatures again.

### Edit operations

One schema in `core`, used by the AI, the client-comment flow, smart-suggestion fixes and tests:

```ts
type EditOp =
  | { op: "replace_text"; docId; blockId; from; to; text }
  | { op: "insert_block"; docId; afterBlockId; block }
  | { op: "delete_block"; docId; blockId }
  | { op: "update_line_item"; id; patch }
  | { op: "add_line_item"; item }
  | { op: "remove_line_item"; id }
  | { op: "add_milestone"; milestone }
  | { op: "update_milestone"; id; patch }
  | { op: "shift_milestones"; fromId; days }
  | { op: "set_payment_schedule"; steps }
  | { op: "toggle_clause"; clauseId; enabled }
  | { op: "edit_clause"; clauseId; text }
  | { op: "set_variable"; key; value };
```

Applying a batch:

1. Zod-parse every operation; drop the batch if any is invalid.
2. Check targets: every ID exists in **this** deal pack and document; signed contracts reject all
   operations.
3. Apply data operations to a copy of the structured data in `core`, then run the **consistency
   checker** (totals, percentages sum to 10,000 bp, dates in order, deposit matches the contract,
   every variable resolves, no `[ADD: …]` left before sending).
4. Build a preview: text operations become ProseMirror diff decorations; data operations become
   before/after rows. Contract operations are always marked "needs review"; operations that weaken
   protection (deposit, IP on payment, liability cap, kill fee) get a warning badge.
5. On accept (all or some), apply as **one ProseMirror transaction plus one database transaction**,
   write one `document_versions` row and one `ai_edits` row. Undo reverts both.

As built (D68): the operations are `packages/core/src/deal/ops.ts`, with amounts in whole units
and `{{key}}` values in text; the deal is one JSON object (D65), so "one database transaction" is
one deal save plus one document save per changed document, and undo is one button that puts all
of them back.

## AI layer

```mermaid
sequenceDiagram
  participant U as Editor
  participant W as apps/web (SSE)
  participant A as ai.quickEdit
  participant P as Provider
  U->>W: selection + action (block IDs, text, voice id)
  W->>A: Zod-checked input, Actor
  A->>P: stream(fast model, cached system + voice, delimited text)
  P-->>U: tokens (shimmer on target blocks)
  A->>W: final ops, validated
  W-->>U: diff preview or direct apply (user setting)
  W->>W: ai_runs row (model, tokens, cost, latency)
```

- **Providers:** one interface with `generateStructured` (today) plus `stream` and
  `streamStructured`. Implementations: Anthropic and OpenRouter (today's). _Decision A_ below.
- **Router:** each task declares a tier (`fast` or `strong`) and a size estimate; the router maps
  tiers to models from config. No model names in feature code.
- **Tasks** are typed functions: input schema, versioned prompt, output schema, one retry on schema
  failure, timeout, cancel via `AbortSignal`, `ai_runs` row. The task list is section 9 of the
  brief.
- **Context is small:** only the target blocks, the structured data they reference, the voice
  profile and the rules. System prompt, voice profile and schemas are cached.
- **Truth:** today's facts-only rule and truth review carry over. Missing facts become `[ADD: …]`
  marks that block sending.
- **Untrusted input** (posts, screenshots, client comments) is wrapped in delimiters and labelled
  as data. Models have no tools. Output is only operations, validated and reviewed.
- **Proof selection:** portfolio items get embeddings (pgvector); retrieval by similarity, then a
  small rerank call.
- **Evals** run in CI when files under `packages/ai/prompts` change, with a spending cap.

## Proof library

What drafts may say about the user. Built in M1 step 7 ahead of the cut-over, so the owner's
profile moves into its final home once.

- **Facts** (`profile_facts`): identity, skills, experience, education, links, rates. Each has a
  stable `key` that drafts cite (the same ids the old `me.md` produced), a status (`draft` or
  `ready`) and a private flag. Private facts are never put in drafts; they are only used to block.
- **Projects** (`portfolio_items`): what was built, the problem, the result, role, client, period,
  stack, tags and links. A project can only be `ready` once it says what was built. The library
  shows what each project still lacks.
- **Sources** (`knowledge_sources`): a CV (PDF in the private `knowledge` bucket under
  `{workspace}/{source}/cv.pdf`), a website, pasted text, or a `/project` note from Telegram.
  Users can add a source and ask for it to be read again; only the worker changes anything else.
- **Suggestions** (`suggestions`): what reading a source proposes. Accepting a fact adds it as
  ready; accepting a project adds it as a draft for the user to check; a suggestion for an existing
  project only fills in what it lacks. Reading again replaces the source's open suggestions and
  says so when nothing changed (content hash).

Reading a source (`read-source` job): the database announces a new or re-read source with
`NOTIFY`, a minute scan catches anything missed or stuck. Websites are fetched through
`safeFetch`: http(s) on standard ports only, every resolved address checked at connect time and
after each redirect (no private, loopback, link-local or metadata addresses), 2 MB and 10 s
limits; up to four of the site's own project pages are read too. PDFs are checked by their first
bytes and read with `unpdf`, loaded only when needed.

Truth: the model (`suggestFromSource`) must quote its evidence, and code checks every suggestion
against the source before the user sees it. A project or fact whose quote is not in the source is
dropped; a fact's value must appear in the source; a sentence with a number the source does not
have, or with mostly new words, is emptied. Every run is written to `ai_runs`.

Drafting: the bot finds the owner's workspace through their linked Telegram chat and drafts from
the library's ready facts and projects. If the chat is not linked, the library is empty or it
cannot be read, drafting uses the profile files as before. Style and banned phrases still come
from the files until voice moves over in M2.

The web app builds with webpack (`next dev --webpack`): the shared packages are NodeNext
TypeScript (`./facts.js` meaning `./facts.ts`), which Turbopack cannot resolve.

## Background jobs

_Decision B:_ **pg-boss** (recommended) or Inngest.

- pg-boss runs on the Postgres we already have: no new vendor or bill, jobs can be created in the
  same transaction as the data that needs them, retries and cron-like schedules are built in.
- Inngest has a nicer dashboard and step functions, but adds a paid service at scale and an
  external dependency for every reminder.

Jobs: `render-pdf`, `send-email`, `followup-due` (scheduled per application), `read-source`, `daily-digest`,
`embed-portfolio`, `draft-from-telegram`, `expire-share-links`, `delete-account`. Every job has an
idempotency key (for example `followup:{applicationId}:{n}`).

Built so far (M1 step 6), in `apps/worker`, started inside the bot process when
`SUPABASE_V1_DB_URL` is set:

- `followups-scan` runs every 10 minutes and once at startup. It asks the database
  (`app.due_followups`) which reminders are due: sent or viewed applications, a linked Telegram
  chat, and 9:00 or later in the user's time zone. One row per application, the latest overdue
  reminder.
- `followup-due` sends one reminder. It marks the reminder prompted and calls Telegram inside one
  transaction (`app.mark_followup_prompted` checks the due time it saw), so a failed send retries
  and a repeated job sends nothing. Older open reminders of that application are cancelled.
  Key: `followup:{followupId}:{dueAt}`, so a snoozed reminder gets a new job.
- `expire-link-tokens` runs daily and deletes Telegram link tokens a day past expiry.

All queues use the `exclusive` policy: one queued or running job per key. The worker's functions
live in the `app` schema, which the API does not expose, and only the database owner can run them.
The owner's old reminders (`apps/bot/src/scheduler/followups.ts`) run only while the owner's chat
is not linked; after that the worker sends them, with the bot's Draft follow-up, No reply and
Snooze buttons.

## Cut-over of the bot (M1 step 7)

`LinkedRepository` (`packages/db/src/v1/applications.ts`) is the bot's store. It checks at most
once a minute whether the owner's chat is in `telegram_links`. Until it is, everything goes to the
old database as before. Once it is, `V1Repository` writes there instead, so the web tracker shows
every job the bot drafts:

- A bot job is a `jobs` row plus one `applications` row; the bot's job id is the application id.
  `jobs.extraction` holds what the web shows and the bot's full extraction under `job`; each
  `drafts.content` holds the web fields and the bot's full draft under `draft`, so both read back
  unchanged.
- Statuses map to stages: offer is won, rejected and no reply are lost with the reason
  "Rejected" or "No reply". Stage changes go through `set_application_stage`, the function the
  web app uses, so follow-ups are scheduled and cancelled the same way.
- If the link lookup fails the last answer is kept, so a network blip does not split the history.

`import:history <email> --hosted` copies the old jobs, drafts, status changes, a pending reminder
and the bot's message links into the workspace with their original dates. It checks first that
every job reads back unchanged and writes nothing otherwise; jobs carry `imported_from`, so a
rerun only adds new ones. Run it after linking the chat, so nothing is created in the old
database afterwards.

## Job capture on the web (M2 step 1)

New job (`/app/jobs/new`) takes pasted text, a link and up to eight screenshots. The server
action checks each file by its first bytes (PNG, JPEG or WebP only, 8 MB each), stores it in the
private `captures` bucket under the workspace's folder with a generated name, and calls
`create_job_capture()`, which writes the job (`capture_status = 'pending'`) and its `job_inputs`
in one transaction as the signed-in user, so row-level security applies.

The worker hears `job_capture_pending` (a one-minute scan covers missed notifications and reads
stuck after a restart), claims the job by moving it to `reading`, opens links through
`safeFetch` (public addresses only), downloads screenshots with the secret key and checks their
bytes again, then runs the same `extractJob` as the bot and writes the result with `jobColumns`,
so the web and the bot store jobs the same way. Users cannot set `reading` themselves.

The review page (`/app/jobs/[id]`) waits while the job is read, then shows the fields to check;
fields the model was unsure of are marked. Saving writes the corrections (a changed field counts
as certain) and creates the application. Discard deletes the job and its screenshots.
`pnpm dev:worker` runs the worker against the local stack with a free stand-in reader;
`--live` uses OpenRouter.

## Fit score (M2 step 2)

`scoreFit` (`packages/ai/src/pipeline/fit.ts`) gives the model the job and the workspace's Ready
library (non-private facts and Ready projects) with short ids (`F3`, `P2`). The model only
judges each requirement (must-have or not; strong, partial or no match; which ids show it) and
lists red flags with an exact quote. `computeFit` does the rest in code:

- A match with no real library id behind it counts as no match. A red flag whose quote is not in
  the post is dropped.
- Score: must-haves weigh 2, others 1; strong counts 1, partial 0.5. Any missing must-have caps
  the score at 60; each red flag takes 10 off (30 at most).
- Verdict: Apply from 70, Maybe from 45, otherwise Skip; a passed deadline (in the user's
  timezone) or signs of a scam always give Skip. It is a suggestion; the user decides.
- Reasons keep the `+ ...` / `- ...` format the web reads, naming the proof for each match.

A job asks for a score with `jobs.fit_status = 'pending'`: after a capture is read, when the bot
adds a job post, or with Score again. The worker (`apps/worker/src/fit/score.ts`) claims it,
writes a `fit_checks` row and an `ai_runs` row, and marks it done; an empty library fails with a
message pointing to it. Users may request a score but not write one: `fit_checks` is read and
delete only for them. Scoring uses the extraction model (`MODEL_EXTRACT`).

## Safe uploads (M2 step 3)

Every image the web app stores goes through `prepareImage` (`apps/web/lib/uploads.ts`):

- The type comes from the first bytes (`sniffImage`): PNG, JPEG or WebP only, whatever the name
  or the browser says. 8 MB per file; at most 40 megapixels, read from the header without
  decoding, so a small file cannot expand into gigabytes of pixels later.
- Metadata is removed without touching pixels (`stripMetadata` in `packages/core/src/images.ts`,
  plain TypeScript, no native image library on the 512 MB server): JPEG EXIF, XMP, IPTC and
  comments; PNG text, time and EXIF chunks; WebP EXIF and XMP. Colour profiles stay. A JPEG's
  rotation flag goes with the EXIF, which matters little for screenshots.
- Files go to private buckets under the workspace's folder with generated names. Pages show them
  through signed links that expire after five minutes.
- The browser first scales images to 2400 px on the longest side (`lib/shrinkImage.ts`), so eight
  screenshots fit in one request (Vercel accepts 4.5 MB) and the model reads fewer pixels. The
  server trusts none of it and checks every file again.

The review page shows what the user gave (screenshots, link, pasted text) beside the fields.

Before hosting on Vercel: CV uploads (up to 5 MB, one request) are above Vercel's 4.5 MB request
limit and need direct-to-storage uploads, and the app has no Content-Security-Policy header yet.

## Voice profile (M2 step 4)

The Voice screen (`/app/voice`) collects messages the user wrote (`voice_samples`, with the
channel) and builds a voice profile from the 20 most recent once there are three. The worker
(`apps/worker/src/voice/build.ts`, `build-voice` queue, `voice_profile_pending` notifications)
runs `buildVoiceProfile` (`packages/ai/src/profile/voice.ts`):

- The model gives the tone, openings, sign-offs, phrases used and avoided, and habits as rules.
- Openings, sign-offs and phrases must appear in the samples (`[Name]` stands for any name) or
  they are dropped. Sentence length and emoji use are measured in code.
- The profile (`voice_profiles.profile`, shape in `packages/core/src/voice.ts`) is the user's to
  edit; "Learn again" rebuilds it and replaces edits after a confirm. Users may request a build
  but not mark one done.

Drafts read it through the same loader as the library (`libraryForChat`): once a profile is
built, `styleFromVoice` replaces the files' style (guide from the profile, the user's rules, the
samples as examples), and the phrases to avoid join the global banned list. Without a built
profile the files' style is used, as before.

## Portfolio images, reviews and matching (M2 step 5)

- Project images: up to six per project in the private `portfolio` bucket under the workspace's
  folder, through the same `prepareImage` checks as captures (bytes, size, pixels, metadata
  stripped). The first is the cover; the user can reorder and remove them. Pages use
  five-minute signed links. Deleting a project deletes its images; its reviews stay, unlinked.
- Reviews: the client's words with their name, role and a link anyone can open (`source_url`
  must be http(s)). Only real reviews; there is no way to write one without a source.
- Matching: `match_projects(workspace, terms, n)` ranks Ready projects by full-text search over
  title, stack and tags (weight A) and what was built, the problem and result (weight B), with
  English stemming, plus a bonus for each stack item or tag named exactly. `matchTerms`
  (`packages/core/src/matching.ts`) turns a job into terms (role, requirements, asks, minus
  filler words). The fit score sends the model the 8 best matches instead of every project. No
  embeddings and no extra service (the owner's choice); embeddings can replace the function
  later without changing its callers.

## Onboarding (M2 step 6)

- Goal: sign-up to a scored job in under five minutes. A new account (`profiles.onboarded_at`
  null) is sent from the tracker to `/app/welcome`, five steps, each saved on its own:
  1. You: name, what you do, skills, optional rate and currency; the browser's time zone. Name,
     headline and skills become Ready facts (the user typed them, so they are true); skills
     already in the library are not added twice.
  2. Your work: one to three projects (name, what was built, stack). They are Ready, and the
     stack doubles as tags so matching finds them. Images are added on the project page later.
  3. Your voice: up to three messages; with three or more the voice build starts.
  4. Your brand: accent colour, font style, optional logo (safe upload path, `portfolio`
     bucket). Saving it marks onboarding done.
  5. First job: the normal capture form; the job is read and scored against step 2.
- "Skip setup for now" marks it done at any step; everything stays reachable in the app.
  Accounts made before onboarding existed were marked done by the migration.
- Measured locally with the stand-in reader: 188 seconds from asking for the sign-in link to
  an Apply score, typing every field.

## Before hosting: CV upload and Content Security Policy

- CV upload goes straight from the browser to Supabase Storage, so it never passes through the
  app server (Vercel caps a request at 4.5 MB; CVs may be 5 MB). `startCvUpload` checks the size
  and returns a one-time signed upload link for a path the server chooses
  (`{workspace}/{id}/cv.pdf`); the browser PUTs the file; `finishCvUpload` downloads it, checks
  it is a PDF under 5 MB (removing it otherwise) and adds the source. The `knowledge` bucket
  also enforces 5 MB and PDF. Server actions now accept 4.5 MB, matching the host.
- Content Security Policy, set per request in `proxy.ts` (`lib/csp.ts`): scripts only with a
  fresh nonce (`'strict-dynamic'`), which Next.js adds to its own scripts; Supabase is the only
  other origin (signed image links, CV uploads); no framing, no plugins, forms only to the app.
  Styles allow inline (`<style>` from Next.js and components; styles cannot run code). Pages
  are all rendered per request already, which nonces need. Development adds `'unsafe-eval'`
  and the hot-reload socket.

## Proposal drafts on the web (M3 step 1)

- An application's page has a Proposal card: where it goes (channel, defaulting to the post's)
  and an optional instruction. It sets `applications.draft_status = 'pending'` with
  `draft_channel` and `draft_instruction`; users can only request, never mark written
  (restrictive policy). A trigger notifies `application_draft_pending`; the worker queue
  `write-draft` has no automatic retry (a draft costs several model calls), and a one-minute
  scan picks up missed or stuck requests.
- The worker (`apps/worker/src/draft/write.ts`) builds the profile only from the workspace's
  rows: Ready, non-private facts (private values are blocked from the text), the 6 projects that
  best match the job (`match_projects`), the voice profile once built, and `DEFAULT_BANNED` plus
  the user's phrases to avoid. It never reads the owner's `profile/*.md` files, which the bot
  falls back to when no library is linked.
- Then the bot's pipeline runs unchanged (`generateDraft`: write, code checks, truth review, up
  to two fix rounds) and a new `drafts` version is saved in the shape the bot writes
  (`draftColumns`, now in core), with an `ai_runs` row. A recruiter's message gets a reply, a
  post an application. Gaps and unresolved checks show under "Only for you".
- The page refreshes every two seconds while writing and shows the newest version as it
  arrives; older versions stay selectable.
- Locally the free stand-in writes a plain draft from the first matched project and the name;
  it cannot judge claims, so its truth check always passes and the draft says it is a stand-in.

## Quick edits, streamed (M3 step 2)

- `StreamingProvider.streamText` streams plain text. OpenRouter implements it with
  `stream: true`, the same zero-retention hosts, and hosts sorted by latency. It records the time
  to the first piece of text. No retries once text has started, and a stop from the user ends
  the request and is reported as `cancelled`, not as a failure.
- `quickEdit` (`packages/ai/src/edit`) runs Shorter, Clearer, More confident, Friendlier, More
  technical, Simpler English, Fix grammar, Translate and Ask on a passage of up to 4000
  characters. The passage is wrapped and labelled as data. The rules: keep every fact, add none,
  and write `[ADD: …]` where a fact is missing.
- `editWarnings` (core) compares the result with the original. It flags new numbers, amounts,
  emails, links, avoided phrases, dashes and emojis for the user to confirm, and lists the
  `[ADD: …]` marks (they will block sending).
- `POST /api/ai/edit` in the web app streams server-sent events (`delta`, then `done` or
  `error`). It checks the session and two-factor itself, answering with a status instead of a
  redirect. It allows 120 quick edits per workspace per hour.
- Every run, including stopped and failed ones, gets an `ai_runs` row with `first_token_ms`.
  Users can only read `ai_runs`. The route writes it with the secret-key client
  (`lib/supabase/admin.ts`), and a lint rule allows that client only in `apps/web/lib/ai`.
- The real model runs only in production or with `AI_MODE=live`; otherwise the free stand-in
  edits. The root `.env` holds the real key, and `pnpm dev:v1` would otherwise pick it up.
- `pnpm latency:v1 [--live]` measures p50 and p90 for first words and the whole edit.

## Proposal editor (M3 step 3)

- `documents` holds an application's proposal as ProseMirror JSON (`kind = 'proposal'`, one per
  application) with a `version` that goes up on every save. `document_versions` is its history.
  Users can read both but write only through three functions:
  - `start_proposal(application, draft version, subject, content)` opens an AI draft in the
    editor, the first time or in place of the current text.
  - `save_document(document, base version, subject, content)` refuses a save whose base version
    is old (`40001`). A second tab never overwrites newer text; it stops and asks for a reload.
    Saves by the same person within ten minutes share one history entry, so history stays
    readable.
  - `restore_document_version(entry, base version)` puts an old entry back as a new version.
    Nothing in the history is changed or removed.
- The latest history entry always equals the document, so replacing the text never loses what
  was there.
- Blocks (paragraphs, lists, list items) carry stable ids from Tiptap's UniqueID extension, the
  same 12-character ids `newBlockId` makes on the server. AI edits in step 4 point at them.
- `packages/editor` holds the Tiptap setup. Only paragraphs, line breaks, lists, bold and italic
  are allowed, since that is what survives pasting into LinkedIn, Upwork or email.
  `@applyvue/core/documents` has the plain-JSON side: `docFromText`, `docToText` (for copying
  and checks), `blockIds` and `docSchema`, which the server checks every save against.
- Autosave runs a second after typing stops, one save at a time. It also saves when the tab is
  hidden and warns before leaving with unsaved text. Failures that can pass are retried after
  4 seconds, doubling to a minute; a refused document is not retried.
- The document goes to the server action as a JSON string: ProseMirror's attribute objects have
  no prototype, and React's server-action transport does not send them as plain data.

## AI edits in the editor (M3 step 4)

- Selecting text shows a bar (Shorter, Clearer, Fix grammar, and More: More confident,
  Friendlier, More technical, Simpler English, Translate, Ask). ⌘K in the editor opens a command
  bar for the selection, or for the whole proposal when nothing is selected. The app's own ⌘K
  palette skips the key then (the editor listens in the capture phase and marks it handled).
- `editTarget` (`packages/editor/src/aiEdit.ts`) turns the selection into text: the selection
  clipped to each paragraph it touches, joined by blank lines. Line breaks count as one
  character, so offsets in a paragraph's text are document positions.
- The answer streams from `POST /api/ai/edit` (step 2) while the target shimmers. Then
  `changesFor` diffs it paragraph by paragraph, word by word (`diffText` in core: words, spaces
  and punctuation are separate tokens; changes one space apart are joined). If the model changed
  the number of paragraphs, the whole target becomes one change that replaces the paragraphs.
- The preview is a ProseMirror plugin (`AiPreview`). Removals are struck through and additions
  highlighted, with ✓ and ✕ per change. It blocks typing while shown so positions stay valid.
  ⌘↵ applies the kept changes, Esc stops the stream or drops the preview.
- Applying is one transaction kept apart in the undo history (`closeHistory`), so one ⌘Z takes
  the whole AI change back. It is saved at once with `save_ai_edit` as its own history entry
  labelled with the action ("Fix grammar, 2 of 3 changes").
- The route's warnings (new numbers, amounts, emails, links, avoided phrases, dashes, emojis)
  and `[ADD: …]` facts show on the preview before applying.
- There is no separate `ai_edits` table yet: the history label records what was applied. It
  comes with client comments, which need per-change records.
- `pnpm eval:edits [--live]` runs 40 made-up cases checked by code, and prints first-word and
  whole-edit latency.

## Sending (M3 step 6)

- `prepareSend` (`packages/core/src/send.ts`) shapes the saved proposal for its channel: plain
  text (a LinkedIn connection note becomes one line), simple HTML for email, and the length
  against the platform's hard limit. Blockers: `[ADD: …]` facts (subject included), an empty
  text, an email without a subject, a text over the limit. Nothing goes out while one is listed.
- Copy: the bar under the editor copies for the channel; email copies HTML and plain text, and
  the subject on its own. Marking as sent stays the user's click.
- Email (ADR 0009): Send email… saves, shows To (copied exactly from the post), From ("name via
  Applyvue" on the app's address), Reply-To (the user's own address), the subject and the body,
  and sends that saved version on Send now. The server reads the document from the database,
  never the browser's text.
  - `email_sends` (migration 1700) logs every send. `start_email_send` claims the current
    version only, refuses one already sent or being sent and more than 30 a day per workspace;
    `finish_email_send` records the result and moves a drafted application to Sent.
  - Resend in production or with `MAIL_MODE=live`, the local Mailpit otherwise. The idempotency
    key is the document version, so a retry after a timeout cannot send twice.
- Gmail drafts are deferred (D59): `gmail.compose` is a restricted scope that needs a paid
  yearly assessment for public use.
- Telegram: replying to a draft message with an instruction revises that draft's job, not the
  newest one (test in `apps/bot`).
- AI speed: the Stats page shows p50/p95 time to first words and to finish per task over 30 days
  from `ai_runs`, with quick edits judged against the M3 targets once there are five runs.

## Tracker and follow-ups (M4)

- **Filters** (platform, fit band, follow-up due) and search live in the address bar (`?q=&platform=&fit=&due=1`), updated through the history API so typing never refetches the page. `lib/tracker/filters.ts` holds the rules and their tests.
- **Drawer:** a plain click on a card or row opens `?open=<id>` over the tracker (stage, fit, proposal, contact details, timeline, via the `applicationOverview` server action). Back and Esc close it; modifier clicks open the full page.
- **Timeline** adds emails sent, proof link made and opened, follow-ups sent, and stage changes made by the client.
- **Follow-up schedule:** `mark_followup_sent`, `move_followup`, `add_followup`, `skip_followup` (security invoker, so row-level security decides). Moves keep reminders in date order; adding is limited to ten per application and to sent or viewed applications.
- **Follow-up drafts:** the web sets `applications.draft_kind = 'followup'`; the worker's `write-draft` job finds the newest application or reply draft, uses the proposal document's text when there is one, and writes kind `followup` on that channel. `draft_kind` is cleared when the job ends.
- **Notifications:** table `notifications` (kind, title, application or job, read_at), written only by database triggers (`views` insert, `applications.draft_status`, `jobs.capture_status`) and `app.mark_followup_prompted`. Members read their workspace's rows; `mark_notifications_read(ids)` marks some or all. The bell (`components/NotificationBell.tsx`) polls a server action every minute while visible; the worker's daily job deletes rows older than 90 days.
- **Insights:** `packages/core/src/insights.ts` turns sent applications (stages reached from `stage_events`, first reply time, title, channel, budget columns, words in the text as sent) into rates, a median time to reply, breakdowns by job type, platform, budget and length, and tips gated at 10 sent per side. Budgets come from `budget_text` in the extraction, read into the `jobs.budget_*` columns by `budgetColumns` (`packages/core/src/jobRows.ts`). `lib/data/insights.ts` loads up to 2000 rows; the Stats page shows them.
- **Reminders:** `app.due_followups` now returns a chat id (linked Telegram) and an email (the owner's sign-in address when `workspace_settings.reminder_email` is on). The worker emails first through the shared mailer in `packages/core/src/mail.ts` (Resend or Mailpit), then sends Telegram. A reminder with nowhere to go stays open.

## Documents and PDF

- Six themes in `packages/documents`, each a set of CSS variables over one print stylesheet,
  coloured by the user's brand kit.
- One HTML renderer for the editor preview, the client view and the PDF, so they cannot drift.
- PDF: the worker renders the same HTML in headless Chromium. DOCX for contracts via the `docx`
  library from the same document JSON.
- Editor HTML is sanitised with a DOMPurify allow-list before rendering and before PDF output.

## Public links

- `/p/{token}` (proof page) and `/d/{token}` (deal pack). 128-bit random tokens; only the SHA-256
  hash is stored in `share_links` with scope (`view`, `comment`, `sign`), expiry and `revoked_at`.
- `noindex` header and meta, strict CSP, `frame-ancestors 'none'`.
- View tracking writes to `views` (first, last, count, time on page) without cookies or PII beyond
  a hashed IP for rate limiting.
- **Proof page (M3 step 5, built).** One live link per application (`share_links`, migration
  1600), showing up to six Ready projects the user picks (the job's best matches to start),
  with images, links and reviews, the user's name, headline and skills. A project moved back to
  draft drops off the page.
  - The token is `HMAC-SHA256(SHARE_LINK_SECRET, link id)`, cut to 128 bits. The database keeps
    only its SHA-256, yet the owner can copy the link again. Changing the secret breaks every
    link already sent.
  - The page and view recording run with the secret key (`apps/web/lib/share/proof.ts`, the only
    other place the lint rule allows it) through `proof_page` and `record_proof_view`, which only
    `service_role` may call. Users create, change and turn off links through
    `create_proof_link`, `set_proof_projects` and `revoke_share_link`.
  - Views come from the page's script (`/p/{token}/ping`), so link previews in chat apps never
    count. Pings from other sites and known bots are dropped. A new visit counts after 30 quiet
    minutes; time on page grows by at most the time since the visitor was last seen. The owner
    opening their own link sees a note and sends no pings.
  - The first view of a sent application moves it to Viewed (`stage_events.source = 'client'`).
  - Headers: `X-Robots-Tag: noindex, nofollow, noarchive`, `Referrer-Policy: no-referrer` (the
    token never leaks when a client opens a project link), `no-store`. Unknown, turned-off and
    expired links are the same 404.
- **Deal client view (M5 step 7, built, D70).** "Share with client" on the deal pack checks the
  deal and saves it with its documents as the next version in `deal_sends` (migration
  `20261212000100`, `publish_deal`), making the application's deal link on the first share.
  - `/d/{token}` reads the newest version with `deal_view` (secret key, in
    `apps/web/lib/deal/client.ts`, the third place the lint rule allows it). Tabs show each
    document through the shared renderer in a sandboxed frame; add-on ticks recompute totals,
    payments and the documents in the browser.
  - Client actions (`app/d/[token]/actions.ts`): `client_set_addons`, `client_add_comment` (30 an
    hour per link) and `client_accept_deal`, each refused for a version that is no longer the
    newest or already accepted. Views use `record_deal_view` and the same rules as proof pages.
  - Same headers as proof pages; the owner opening their link sees a note and no forms.
  - Comments on the deal pack (M5 step 8, D71): Apply with AI (`applyCommentWithAi`) opens the
    usual review; Summarise (`summarizeComments`) groups the open comments on the live link;
    Resolve and Reopen through `resolve_deal_comment` (migration `20261212000200`), shown to
    the client too.
- **Signing (M5 step 9, built, D72).** Migration `20261212000300`: `deal_signatures` (one per
  party per version), `deal_sign_codes` (HMAC only, no user access), and `signed_html`,
  `signed_hash`, `frozen_at`, `completed_at` on `deal_sends`.
  - The client asks for a code (`client_request_sign_code`) and signs with it (`client_sign_deal`,
    which returns `wrong_code` so a wrong try is counted); both are secret-key only, through
    `app/d/[token]/actions.ts`. The freelancer signs with `freelancer_sign_deal` as themselves.
  - The first signature freezes the version (`app.freeze_send`, SHA-256 in Postgres); add-ons and
    Accept are then refused. The second sets `completed_at` and writes `deal.signed_by_both`.
  - Signed copies: `lib/deal/signed.ts` emails both files to each party (idempotent per party) and
    serves them at `/d/{token}/signed/{documents|certificate}` and, for members,
    `/app/applications/{id}/deal/signed/{sendId}/{file}` (`my_signed_record`).
  - Events are in `audit_events` with UTC time, IP and user agent. The PDF and its hash come in
    step 11, made from the frozen HTML.
- **Deposit (M5 step 10, built, D73).** Migration `20261212000400`: `deposit_received_at` and
  `deposit_received_by` on `deal_sends`, `mark_deposit_received(send, received)` for members once
  the version is agreed, and `deal_view` returns them with `payment_instructions` from the live
  deal pack. Core: `dueOnSigning` and `payLines` in `deal/sign.ts`; the checker warning
  `no_payment_instructions`. Web: the instructions field in `PricesEditor`, `DealDeposit` on the
  share card, the Deposit section on `/d/{token}`.
- **Signed PDF and Word (M5 step 11, built, D74).** Migration `20261212000500`: `pdf_status`,
  `pdf_updated_at` and `copies_sent_at` on `deal_sends`, `deal_signed_pdfs` (bytea with a generated
  `sha256`), `retry_signed_pdf`, `my_signed_pdf`, `deal_signed_pdf` (secret key). Worker:
  `src/deal/pdf.ts` (Chromium print, `joinPdfs`) and `src/deal/signed.ts` (`finishSigned`: PDF,
  then the signed-copy emails), queues `signed-finish` and `signed-scan`, channel `deal_signed`.
  Core: `deal/signed.ts` (record parsing, `signedCopyMails`), `deal/docx.ts` (`documentDocx`),
  `tableData` in `deal/render.ts`. Web: `/d/{token}/signed/pdf`, the owner's `.../signed/{id}/pdf`,
  and `.../deal/docx/{kind}` behind the Word button.
- **Deal events (M5 step 12, built, D75).** Migrations `20261212000600` (notification kinds
  `deal_viewed`, `deal_commented`, `deal_addons`, `deal_accepted`, `deal_signed`, `deal_expired`)
  and `20261212000700`: `app.client_move` (stage move by the client, source `client`, reminders
  end), `app.notify_deal` (grouping), triggers on `deal_comments`, `deal_sends` and
  `deal_signatures`, `app.notify_proof_viewed` now tells deal links from proof links,
  `set_deal_link_expiry`, `share_links.expiry_notified_at` and `app.notify_expired_deal_links`
  (worker queue `deal-links-expire`, every 15 minutes). Web: `DealLinkExpiry` on the share card;
  deal notices link to the deal pack.
- **Plans and usage (M6 step 1, built, D76, D77).** Migration `20261212000800`: enums
  `plan_name`, `usage_metric`; tables `subscriptions` (service key writes) and `usage_counters`
  (workspace, month, metric); `app.workspace_plan`, `app.plan_limit`, `app.use_quota`,
  `app.release_quota`, `app.require_quota`; triggers on `applications.draft_status`,
  `jobs.capture_status` and `deal_sends` insert; `public.use_quota` (web, bot) and
  `public.my_usage`. Core `plans.ts` reads and words them; web `lib/plans.ts`
  (`countAiEdit`, `blockedBy`, `loadUsage`), `components/plans/PlanCard.tsx`, `PlansLink`; bot
  `Repository.useQuota` and `Intake` `quota`.
- **Billing (M6 step 2, built, D78).** Migration `20261212000900`: Paddle ids, interval,
  `cancel_at` and `paddle_updated_at` on `subscriptions`; `billing_events` (ids only);
  `apply_paddle_subscription` and `record_billing_event` (service role). Core `billing.ts`
  (signature check, subscription parser). Web `lib/billing/paddle.ts` (API calls),
  `sync.ts` (secret-key writes), `webhook.ts` + `app/api/billing/paddle`, `actions.ts`
  (`startCheckout`, `finishCheckout`, `billingPortal`), `components/plans/Billing.tsx`; CSP
  allows `https://*.paddle.com` for frames, connections, images and styles.
- **Settings (M6 step 3, built, D79).** `app/app/settings/page.tsx` in sections with a menu;
  `ProfileForm`, `BrandForm`, `NotificationsForm`, `SettingsForm`; actions in
  `lib/settings/actions.ts` (`saveProfile`, `saveBrandSettings`, `setReminderEmail`); brand
  saving shared with onboarding in `lib/brand/save.ts` and `components/brand/BrandFields.tsx`.
- **Data export (M6 step 4, built, D80).** Migrations `20261212001000` (`export_ready` notice)
  and `20261212001100`: `data_exports`, private `exports` bucket, `request_data_export`
  (`pg_notify('data_export_pending')`). Worker `src/export/` (`storage.ts` REST client,
  `archive.ts` zip with fflate, `make.ts` `makeExport` and `expireExports`; queues
  `export-make`, `exports-scan` every five minutes). Web `lib/data/actions.ts`,
  `app/app/settings/DataExport.tsx`, download route `app/app/settings/export/[id]`.
- **Account deletion (M6 step 5, built, D81).** Migration `20261212001200`:
  `account_deletion_codes`, `account_deletions` (counts only), `request_deletion_code`,
  `check_deletion_code`, service-only `account_deletion_plan` and `finish_account_deletion`.
  Web `lib/account/deletion.ts` (actions), `lib/account/delete.ts` (secret-key steps),
  `cancelSubscriptionNow` in `lib/billing/paddle.ts`, `app/app/settings/DeleteAccount.tsx`.
- **Privacy page (M6 step 6, built, D82).** `app/privacy/page.tsx` (public) renders
  `PROVIDERS` from `packages/core/src/providers.ts`; contact from `SUPPORT_EMAIL`.
- **Rate limits (M7 step 1, built, D84).** Migration `20261212001300`: `app.rate_counters`,
  `app.rate_rule`, `app.rate_hit`, `public.rate_limit` (server only, keyed hashes),
  `public.my_rate_limit` (user buckets), `app.prune_rate_counters` (worker, hourly). Web
  `lib/security/rate.ts` (`withinLimit`, `withinUserLimit`, `clientIp`) and
  `lib/security/origin.ts` (`sameOrigin`).
- **Browser tests (M7 step 2, built, D85).** `apps/web/playwright.config.ts`, `apps/web/e2e/`
  (`auth.setup.ts`, `a11y.spec.ts`, `documents.spec.ts`, `diff.spec.ts`); CI job `browser`.
  `components/MotionPreference.tsx` makes animations follow the reduce-motion setting.
- **Evals, budgets and smoke test (M7 step 3, built, D86).** `evals/scores.json` with
  `packages/ai/src/evals/scores.ts` (`finishEval`, `--check`, `--record`); page budgets
  `apps/web/e2e/perf.spec.ts`; k6 `apps/web/load/smoke.js`; all in the CI `browser` job.
- **Launch pages (M7 step 4, built, D87).** `app/page.tsx` (public home with pricing from
  `public.plan_catalog()`, migration `20261212001400`, read by `lib/plans/catalog.ts`),
  `app/terms`, `app/refunds`, and the shared frame `components/legal` (`LegalPage`,
  `ContactLine`).
- **Public demo (M7 step 5, built, D88).** Content `packages/db/src/v1/demo.ts`, reset
  `public.reset_demo_workspace` (migration `20261215000100`), worker scope
  `apps/worker/src/demo.ts` (stand-in AI and no mail per job), web `app/demo`, `lib/demo`
  (guards, start, links) and `components/demo` (banner and client page note).
- **Deploy (M7 step 6, D89).** Vercel (`apps/web/vercel.json`), Render (`render.yaml`, headless
  Chrome downloaded at build), Supabase migrations by `pnpm db:v1:push` after a dry run; runbook
  `docs/DEPLOY.md`. README screenshots: `apps/web/e2e/readme.spec.ts`.

## Integrations

Each integration is an interface in `core` with an implementation in `packages/integrations` and
a fake for tests: `TelegramSender`, `GmailDrafts` (`drafts.create` only, `gmail.compose`),
`Mailer` (Resend), `Billing` (Paddle), `FileStore` (Supabase Storage). Webhooks (Telegram, Paddle,
Resend) verify signatures before parsing.

## Observability

- pino JSON logs with a request ID on every line; emails, tokens and message bodies redacted.
- Sentry in all three apps. PostHog with event names and IDs only, no content or PII.
- `ai_runs` feeds an internal dashboard with p50/p95 latency and cost per task.

## Environments

### Free hosting phase

Until there are two paying clients, the code keeps its three apps but deploys them as two units:

- **Render free web service** (the existing one): `apps/bot` webhook, `apps/worker` (pg-boss) and
  `/api/v1` started from one entry point. Render's free hours cover one always-on service a month,
  which is why the units are merged. UptimeRobot keeps it awake, as today (D20).
- **Vercel Hobby**: `apps/web` (app and public pages). Hobby is for non-commercial use, so this
  ends when live billing is switched on.
- **Supabase free**: one project, 500 MB database, 1 GB storage. It pauses after a week without
  requests, which daily use prevents.

Move to paid plans when the first of these happens: a second paying client, live Paddle billing,
the free service running out of memory (512 MB, headless Chromium for PDFs is the likely cause),
or the database nearing 500 MB. Splitting the units then is a deploy change only, not a code change.

### Environment table

| Env        | Web              | Bot and worker            | Database                    |
| ---------- | ---------------- | ------------------------- | --------------------------- |
| local      | `next dev`       | `tsx watch`, long polling | Supabase CLI in Docker      |
| preview    | per pull request | none (shared staging bot) | staging Supabase project    |
| production | always-on        | always-on                 | production Supabase project |

The production Supabase project stays separate from LeadDesk. A second Telegram bot is used for
staging so the live bot is never pointed at test data.

## Feature flags

A `flags` table per workspace plus defaults in code: `leads`, `linkedin_drafts`, `clients`,
`time_tracking`, `invoices`, `whatsapp`, `teams`. Off by default. Navigation reads flags, so a
future module is a new route plus a flag, never a half-built screen.

## Slots for later versions

| Version | Hook built in v1                                                                                                                                                                  |
| ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| v1.5    | `job_sources` already models where a job came from; `leads` reserved; the worker can run source polling jobs; LinkedIn drafts are just new channel specs.                         |
| v2      | `clients` reserved and `deal_packs.client_id` nullable from day one; `Money` and payment schedules are ready for invoices; `time_entries`, `invoices`, `payments` reserved.       |
| v3      | `members.role` and workspace IDs everywhere for teams; channel adapters (Telegram today, WhatsApp later) behind one interface; `/api/v1` for the Flutter app and a client portal. |

## Decisions needed before milestone 1

| #   | Decision                            | Recommendation                                                                                                                                                                                                                                                                  | Cost                                     |
| --- | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| A   | AI provider default                 | Anthropic direct as the default (Claude Haiku 5.5 for fast edits, Sonnet 5.5 for drafting and cross-document edits); keep OpenRouter as a fallback and for evals.                                                                                                               | Pay per use; set a monthly cap.          |
| B   | Job queue                           | pg-boss on Postgres.                                                                                                                                                                                                                                                            | None.                                    |
| C   | Web framework                       | Next.js App Router, as the brief says (SSR for public pages, route handlers for SSE).                                                                                                                                                                                           | None.                                    |
| D   | Hosting                             | **Free until two paying clients (owner's choice).** One free Render service runs the bot, the worker and the API as one process (kept awake as today); the Next.js web app on Vercel Hobby while there is no live billing. Move to paid plans when either trigger below is hit. | $0 now. Later about $21 to $40/month.    |
| E   | Supabase plan                       | Free plan: one fresh production project; staging runs locally in Docker. No automatic backups on free, so a manual `pg_dump` each week, kept off GitHub. Pro when the trigger is hit.                                                                                           | $0 now, $25/month later.                 |
| F   | Email, monitoring, analytics, cache | Resend, Sentry and PostHog on free tiers. No Upstash yet: rate limits live in Postgres until traffic needs Redis.                                                                                                                                                               | $0.                                      |
| G   | Billing                             | Paddle sandbox now; live account later (needs approval).                                                                                                                                                                                                                        | Paddle takes a percentage per sale.      |
| H   | Sending rule                        | Replace "draft only, never send email" with the rule proposed in AUDIT.md.                                                                                                                                                                                                      | None.                                    |
| I   | Existing data                       | Migrate the current bot's history into the owner's workspace in the existing database, or start the SaaS in a fresh Supabase project and import once.                                                                                                                           | A fresh project is cleaner; recommended. |
