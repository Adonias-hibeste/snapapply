# Roadmap

Status: **proposed**. Built in seven milestones. Each ends with the app building, all tests
passing and a deploy, followed by a report: what was built, test results, screenshots, speed
measurements and known gaps. v1.5 to v3 get design hooks only (see ARCHITECTURE.md).

Hosting stays free until two paying clients (see ARCHITECTURE.md, free hosting phase).

Before milestone 1 starts, the decisions at the end of ARCHITECTURE.md (A to I) and the two
rule changes in AUDIT.md need an answer.

## Milestone 1: foundation, without breaking the bot

The migration runs in small steps. After every step the live bot is deployed and checked with a
real post before the next step starts.

1. **Monorepo shell.** pnpm workspaces and Turborepo. Today's code moves unchanged into
   `apps/bot` (bot, API, web build, scheduler). Same Render service, same start command, same
   tests. Exit: the live bot answers a post exactly as before.
2. **Extract packages.** Pure code to `packages/core`, AI code to `packages/ai`, storage to
   `packages/db`, components to `packages/ui`, shared config to `packages/config`. Import-boundary
   lint rules on. No behaviour change.
3. **New schema, side by side.** Fresh Supabase project (decision I): `workspaces`, `members`,
   `profiles`, all section 8 tables needed by M1 and M2, `workspace_id` everywhere, RLS policies
   through `app.is_member`, pgTAP tests proving cross-workspace access is denied, generated types.
4. **Auth.** Supabase Auth with magic link and Google, secure cookies, sessions list and revoke,
   optional TOTP. Telegram linking with a one-time deep-link token replaces the owner allowlist.
5. **apps/web.** Next.js App Router with the current screens moved over (tracker, detail,
   follow-ups, stats, settings), reading from the new schema. Command palette, light mode.
6. **apps/worker and the queue.** pg-boss; the follow-up timer becomes scheduled jobs.
7. **Cut-over.** The bot writes to the new schema; the owner's history is imported once; the old
   service stays as a rollback for a week, then is removed.
8. **Design system.** Tokens, Radix-based components, Storybook with stories for each.
9. **CI.** Lint, typecheck, unit, RLS tests, build, gitleaks, `pnpm audit`, pinned actions,
   Renovate. Merging needs green CI.

Exit: sign up with email or Google, link Telegram, send a post to the bot, see it on the board.
RLS tests pass for every table. Docs: SECURITY.md first version, ADRs for decisions A to I.

## Milestone 2: profile, voice, portfolio, capture, fit

- Onboarding in under five minutes: name, role, skills, rates and currency, voice samples,
  three or more portfolio projects with images, brand kit.
- `buildVoiceProfile` from the samples (tone, sentence length, openings, sign-offs, phrases to use
  and avoid), editable by the user.
- Portfolio library with embeddings; real reviews with a source link.
- Job capture on the web (paste, URL, screenshot upload) and Telegram, extended `Job` fields,
  editable extraction.
- Uploads: MIME sniffing, size limits, EXIF stripped, private bucket, signed URLs.
- `scoreFit`: 0 to 100, reasons, red flags, Apply, Maybe or Skip. The user decides.

Exit: a new user can go from sign-up to a scored job in under five minutes. Evals: 30 synthetic
posts with expected fields.

## Milestone 3: proposal, instant AI editing, proof page, send

- `draftProposal` (short and long), `answerScreening`, `selectProof`.
- Proposal editor on Tiptap with stable block IDs and version history.
- Selection bar (Shorter, Clearer, More confident, Friendlier, More technical, Simpler English,
  Fix grammar, Translate, Ask…), the ⌘K command bar, streaming, cancel, ⌘↵, Esc, ⌘Z.
- Edit operations, inline diff, accept or reject each change, one undo step per AI change.
- `[ADD: …]` placeholders that block sending.
- Telegram: reply to a draft with an instruction, get the revised draft.
- Proof page `/p/{token}` with view tracking and `noindex`.
- Send: smart copy, Gmail draft (`gmail.compose`), and send by email through Resend (after
  decision H). Gmail drafts deferred until after two paying clients (D59).
- Internal latency dashboard from `ai_runs`.

Exit: quick actions reach first tokens in under 700 ms at p50 and finish a paragraph in under
2 s, measured and shown. 40 edit-instruction evals pass.

## Milestone 4: pipeline, follow-ups, notifications, insights

- Board and list with Drafted, Sent, Viewed, Replied, Interview, Won, Lost (with a reason), filters,
  search, detail drawer with the full timeline.
- Follow-up schedule per application (day 2, 5 and 10 by default), reminders by Telegram and
  email, `draftFollowup`, mark sent in one click.
- In-app notifications.
- Insights: reply, view and win rates, time to reply, wins by job type, platform, budget band and
  length. Tips only with 10 or more data points, each showing its sample size.

Built (D60 to D63). Job reading now copies the budget text and code reads the amounts.

## Milestone 5: deal pack

The largest milestone; built in this order so each part is usable on its own.

1. Structured data and `Money`, line items, add-ons, discount, tax, deposit, payment schedule,
   milestones with dependencies and review windows, and the consistency checker (≥90% coverage). Built
   (D64): `packages/core/src/deal`, 100% of lines and 96% of branches covered.
2. Documents with variables, six themes, the shared HTML renderer, autosave and history. Built (D65):
   `/app/applications/[id]/deal`; editing the price table and milestones comes in step 3.
3. Budget table editing in place; Gantt-style timeline with drag to move dates. Built (D66).
4. Contract templates (fixed price, milestone SOW, hourly or retainer, mutual NDA), clause library
   with toggles and plain-English hints, "Template only, not legal advice" line. Built (D67).
5. `draftDealPack`, `suggestClauses`, `dealPackEdit` (cross-document) with diff review, contract
   changes always reviewed, weakening changes flagged. Built (D68); live evals 12/12, answer ready at
   p50 1.2 s.
6. Smart suggestions with one-click fixes, `explainClause`. Built (D69).
7. Client view `/d/{token}`: tabs, comments, add-on toggles with live totals, accept. Built (D70).
8. `applyClientComment` and `summarizeClientComments`. Built (D71); live evals 6/6, p50 1.7 s.
9. E-sign: typed or drawn signature, consent, email code, both parties, locked PDF with SHA-256,
   audit trail page, signed copies by email. Changes after signing need a new version. Built (D72): the
   signed HTML is frozen and hashed now; the PDF of it comes with step 11.
10. Deposit instructions and "Mark deposit received". Built (D73).
11. PDF from Chromium in the worker, DOCX for contracts. Built (D74): signed PDF of the frozen HTML
    and the certificate, hashed in Postgres, emailed to both; Word for every deal document.
12. Events (viewed, commented, add-on changed, accepted, signed, expired) notify the user and move
    the stage. Built (D75): bell notices by trigger, grouped comments and add-ons, Replied and Won
    moves (never out of Lost), optional link end date with an expiry notice.

Exit: the full end-to-end test from deal pack to signed PDF passes; cross-document edits show a
diff in under 4 s at p50.

## Milestone 6: plans, billing, settings, privacy

- Free and Pro plans, usage counters, limits enforced on the server, upgrade flow.
- Paddle sandbox checkout and webhooks with signature checks.
- Settings in one place.
- Data export and full account deletion (rows, storage, embeddings).
- Privacy policy page and the list of AI providers that process content.

Steps (order and limits chosen 2026-12-12, D76):

1. Plans and usage: Free and Pro, monthly usage counters, limits enforced on the server before AI
   work is queued, "used X of Y" and an upgrade prompt when a limit is hit. Built (D77): limits in
   the database, counted by triggers and `use_quota()`, plan card in Settings, "See plans" on
   refusals, contracts left out of Free shares.
2. Paddle sandbox: checkout (monthly and yearly), webhooks with signature checks, subscription
   state, manage or cancel. Needs a free Paddle sandbox account from the owner. Built (D78):
   server-made transactions, Paddle.js overlay, signed webhooks, save right after payment,
   customer portal; waits for the owner's sandbox keys to run for real.
3. Settings in one place: account, plan and billing, drafts and follow-ups, notifications,
   Telegram, security, data and privacy. Built (D79): sectioned page with a menu, profile and brand
   editable after onboarding, notifications on their own.
4. Data export: everything in the workspace as a downloadable archive, made by the worker. Built
   (D80): zip of all workspace tables, files and signed PDFs, seven days, bell when ready.
5. Account deletion: rows, storage files and the sign-in, after a typed confirmation and a fresh
   second factor; an active subscription is cancelled first. Built (D81): emailed code when there
   is no authenticator app, deletion stops if billing can't be cancelled.
6. Privacy policy page and the list of providers that process content. Built (D82): `/privacy`,
   providers in `packages/core/src/providers.ts`.

## Milestone 7: hardening and launch

Hardening first, then the public parts (D83). Steps:

1. Rate limits and security pass: one Postgres-backed limiter for sign-in links, AI routes,
   public page actions (comments, codes, views) and email sends; an Origin check on POST routes;
   SECURITY.md as an OWASP ASVS Level 2 checklist with each item marked, known gaps updated.
   Built (D84).
2. Accessibility and visual tests: Playwright in CI with axe on the main pages, screenshots for
   all six themes, the diff view and the signed PDF. Built (D85); the Linux screenshots come
   from CI's manual run once pushed.
3. Performance and evals in CI: page budgets (p50 and p95), a k6 smoke test, free stand-in evals
   on every push, live scores tracked in a committed file (live runs only when asked). Built
   (D86): `evals/scores.json`, `e2e/perf.spec.ts`, `apps/web/load/smoke.js`.
4. Launch pages: a public home page with pricing (Free, Pro at $12/$120), Terms and a Refund
   policy next to Privacy, as Paddle requires before real payments. Built (D87): limits read
   from the database, 14-day refunds.
5. Demo: a fictional freelancer (five projects, 25 applications, three deal packs, one signed);
   public `/demo` that resets every hour, uses the free AI stand-in and sends no email; hero
   screens tuned for 16:9 and 9:16 recordings. Built (D88): `DEMO_MODE=on`, rebuilt hourly by the
   worker, stand-in AI and no email enforced per workspace.
6. README with screenshots and an architecture diagram, then the production deploy (Vercel for
   the web app, Render for the bot and worker with Chromium, hosted migrations after a dry run,
   the owner's Pro row, secrets). Every push and hosted change is asked for first. README,
   screenshots and deploy config built (D89); the deploy itself follows `docs/DEPLOY.md` with
   the owner's approval at each step.

## After v1 (design hooks only)

- **v1.5:** lead finding from sources that allow it (public job-board APIs and RSS, Hacker News
  "Who's hiring", Reddit through its API), saved searches and Telegram alerts, LinkedIn post and
  message drafts (copy only).
- **v2:** clients CRM, work log and time tracking, multi-currency invoices, payment reminders,
  deposit tracking, payment processing.
- **v3:** WhatsApp channel, Flutter app, teams and agency workspaces, client portal.

## Honest sizing

This is a large product. Rough effort, in focused working sessions like the ones so far:
milestone 1 about 6 to 8, milestone 2 about 4, milestone 3 about 6, milestone 4 about 3,
milestone 5 about 12 to 15, milestone 6 about 3, milestone 7 about 4 to 5. Milestone 5 is where
most of the risk sits, which is why it is split into twelve shippable parts.
