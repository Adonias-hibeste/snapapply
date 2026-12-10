# Audit (2026-12-10)

An honest read of the repository before the v1 SaaS build. It covers what exists, what is solid,
what to keep, what to refactor, and the risks of getting from here to the brief.

## Summary

Applyvue today is a working, deployed, **single-owner** product: a private Telegram bot plus a
companion web app served by the same Node service on Render. The AI pipeline (read a post, plan,
draft in the owner's voice, check every claim, fix, report) is the strongest part and carries
straight into v1. Everything around it was built for one person: there are no users, no
workspaces, no row-level policies, no billing, and the follow-up scheduler is an in-process timer.
The brief turns this into a multi-tenant SaaS, so the work is mostly **new modules around a core
we keep**, not a rewrite of what works.

Size today: about 8,700 lines of TypeScript outside tests, 19 test files with 167 passing tests,
3 SQL migrations, 35 commits, CI on GitHub Actions (lint, typecheck, format, test, build).

## What exists

| Area            | Where                                         | What it does                                                                                                                                                                                                                            |
| --------------- | --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Telegram bot    | `src/bot/*`                                   | grammY, webhook with secret header, owner-only allowlist, duplicate-update guard, albums of up to 8 screenshots, one status message edited in place, inline buttons, /log, /stats, /followups, /settings, /profile, /style, /addsample. |
| Extraction      | `src/pipeline/extract*.ts`, `schema.ts`       | Text and vision to a Zod-checked `JobExtraction` with per-field confidence, codes, screening questions, unreadable fields. Lookalike characters (0/O, 1/l/I) are confirmed with the user.                                               |
| Clarify         | `src/pipeline/clarify.ts`                     | Asks the user when a needed value is missing or low-confidence instead of guessing.                                                                                                                                                     |
| Drafting        | `src/pipeline/draft*.ts`, `channelSpecs.ts`   | One structured call plans and drafts per channel (LinkedIn note and message, email, Upwork, chat, form, follow-up, reply, general). Returns a fit score and reasons.                                                                    |
| Checks          | `src/checks/*`, `quality.ts`, `truthCheck.ts` | Deterministic checks (banned phrases, em dashes, length, required codes and answers, details copied exactly) plus a model truth review, up to two fix rounds, a six-line quality report.                                                |
| Voice and facts | `src/profile/*`                               | Profile documents, facts (lines marked `[VERIFY]` are excluded), proofs, a learned style guide with owner rules on top, banned phrases.                                                                                                 |
| AI provider     | `src/ai/provider.ts`, `openrouter.ts`         | One `generateStructured` interface, zero-retention hosts only, cost and latency per call stored in `ai_calls`.                                                                                                                          |
| Storage         | `src/db/*`, `supabase/migrations`             | `Repository` interface with Supabase and in-memory versions. Tables: settings, jobs, job_inputs, drafts, messages, status_events, style_samples, style_guides, profile_docs, ai_calls, processed_updates.                               |
| Follow-ups      | `src/scheduler/followups.ts`                  | Daily reminder from 09:00 in the user's time zone, snooze, follow-up drafting.                                                                                                                                                          |
| Web app         | `web/*`, `src/http/*`                         | React 19, Vite, Tailwind v4, TanStack Query, Hono API at `/api`. Tracker (board and list, drag and drop), application detail, follow-ups, stats, evals, settings. Telegram Mini App and Login Widget sign-in with a signed cookie.      |
| Evals           | `evals/*`                                     | 16 fictional posts (text and rendered screenshots), a made-up profile, extraction comparison and truth-review cases, run by hand.                                                                                                       |
| Demo            | `src/demo/seed.ts`, `video/`                  | Fictional persona with 21 applications, and a Remotion demo video built from real app screenshots.                                                                                                                                      |
| Brand           | `docs/brand`, `web/src/components/Logo.tsx`   | Applyvue mark and wordmark.                                                                                                                                                                                                             |

Not built, although earlier docs mention them: Gmail drafts (deferred in D19), fetching job links,
interview reminders.

## What is solid (keep)

- **The truth model.** Facts come only from the profile, `[VERIFY]` lines are excluded, gaps go to
  the user privately, and a deterministic layer backs up the model review. This is exactly the
  brief's "Backed by your proof" and its `[ADD: …]` rule. It moves into `packages/ai` and
  `packages/core` almost unchanged.
- **Extraction schema and clarify loop.** Per-field confidence and "ask, don't guess" are the right
  base for the editable `Job` in flow 2. The schema needs new fields (platform, client country,
  payment verified, budget type and range, deliverables).
- **Deterministic checks.** Pure functions with good tests. They become part of the consistency
  and style checkers.
- **Provider interface and cost logging.** The shape (typed request, Zod schema, usage, latency)
  matches section 9. It needs streaming and a task router added, not replacing.
- **Telegram hardening.** Constant-time secret check, dedupe table, allowlist middleware, signed
  Mini App data. These carry over; the allowlist becomes "linked chats only".
- **Repository pattern.** Business code already talks to an interface, so moving storage to the
  new schema does not touch the pipeline.
- **Design language.** Dark-first tokens, Inter and JetBrains Mono, restrained motion. It becomes
  the seed of `packages/ui`.
- **Tests and CI habits.** Strict TypeScript, strictTypeChecked ESLint, Prettier, Vitest.

## What to refactor

| Today                                                                                                    | Why it must change                                                                                               | Plan                                                                                                                                         |
| -------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Single owner: `OWNER_TELEGRAM_ID`, settings table with one row, no `user_id` or `workspace_id` anywhere. | Multi-user SaaS with workspaces (section 7).                                                                     | New tenancy tables, `workspace_id` on every row, backfill the current data into one workspace for the owner.                                 |
| RLS enabled but **no policies**; the server uses the service-role key for everything.                    | Fine for one owner, unsafe for many. Section 10 needs RLS enforced and tested.                                   | Policies through an `is_member(workspace_id)` function, pgTAP tests per table, service role only in the worker and for public token lookups. |
| Sign-in only through Telegram.                                                                           | The brief wants email magic link and Google, with Telegram as a linked channel.                                  | Supabase Auth for accounts; Telegram linked by a one-time deep-link token.                                                                   |
| One Node process runs the bot, API, web files and the follow-up timer.                                   | Reminders, PDF rendering and AI jobs need retries and must survive restarts and deploys.                         | Split into `apps/web`, `apps/bot`, `apps/worker`; a durable Postgres queue (pg-boss, see ARCHITECTURE).                                      |
| Follow-up timer in memory, on a free Render instance kept awake by UptimeRobot (D20).                    | A missed wake-up loses a reminder; free instances sleep.                                                         | Scheduled jobs in the queue, which survive restarts and catch up after a missed wake-up.                                                     |
| Draft edits regenerate the whole draft (Shorter, Warmer…).                                               | Section 5 needs structured edit operations, a diff, partial accept and one-step undo.                            | Edit operations in `packages/editor`, generated by new AI tasks; the Telegram buttons call the same tasks.                                   |
| AI calls are blocking, structured-only, through OpenRouter with deepseek models.                         | Quick edits need first tokens in under 700 ms, which needs streaming and a fast model chosen per task.           | Add streaming and a router to the provider layer. Anthropic as a provider, OpenRouter kept as a fallback (decision needed, below).           |
| Vite SPA plus Hono API.                                                                                  | Public proof and deal pages need server rendering, `noindex`, and mobile-first loading; the brief names Next.js. | Move the screens into `apps/web` (Next.js App Router). Components move to `packages/ui` mostly as they are.                                  |
| Money appears only as text in profile documents.                                                         | Budgets need integer minor units and a currency code.                                                            | `Money` type in `packages/core`, never floats.                                                                                               |
| Draft content stored as a JSON blob per draft.                                                           | Documents need block IDs, versions, and history.                                                                 | ProseMirror JSON with stable block IDs, `documents` plus `document_versions`.                                                                |
| Evals run by hand; results hand-copied into `evals/results.json`.                                        | Section 9 wants evals in CI on prompt changes, with scores tracked.                                              | Move to `packages/ai/evals`, run on prompt changes, write results from the run.                                                              |
| CI: no security scans, actions pinned by tag.                                                            | Section 10 supply-chain items.                                                                                   | gitleaks, `pnpm audit`, actions pinned by SHA, Renovate.                                                                                     |

## Rules in the current project that conflict with the brief

These need the owner's decision, because `CLAUDE.md` calls some of them hard rules.

1. **"Draft only: never send anything … email."** The brief adds user-initiated sending: the
   deal-pack link by email through Resend, signed PDFs to both parties, and reminder emails.
   Proposed new rule: _never send on the user's behalf on Upwork, LinkedIn, Telegram, WhatsApp or
   Gmail; app email (Resend) goes out only after the user clicks Send, or for transactional mail
   the user set up (reminders to themselves, signing codes, signed copies)._
2. **"Private: only `OWNER_TELEGRAM_ID` gets a response."** Becomes: only chats linked to an
   account get a response; everyone else is still dropped silently.
3. **Stack swaps and new paid services** (CLAUDE.md asks first): Next.js, Turborepo, Anthropic
   direct, Supabase Auth, pg-boss or Inngest, Upstash Redis, Resend, Sentry, PostHog, Paddle,
   paid Render instances (and maybe Vercel). Listed with costs in ARCHITECTURE.md.
4. **OpenRouter and deepseek were chosen by the owner (D7, D8)** with zero-retention hosts. The
   brief says Anthropic first. Both can live behind the interface; the owner picks the default.
5. **Schema rewrite.** Moving to workspaces touches every table. It is done with additive
   migrations and a backfill, but it is still a schema rewrite, so it needs a go.

## Risks

| Risk                                                                                                                 | Likelihood | Impact | Mitigation                                                                                                                                                                           |
| -------------------------------------------------------------------------------------------------------------------- | ---------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Breaking the live bot during the monorepo move.                                                                      | Medium     | High   | Move code first with no behaviour change, keep the same Render service and start command until `apps/bot` is proven, and keep the old tables readable until the backfill is checked. |
| Scope: the brief is several months of work for one engineer.                                                         | High       | High   | Milestones end deployable; v1.5 to v3 are design hooks only; each milestone has an exit list.                                                                                        |
| AI cost: the OpenRouter key has a $2 limit, and evals in CI spend money on every prompt change.                      | High       | Medium | Route quick edits to the cheapest fast model, cache prompts, run the paid eval suite only when prompt files change, with a budget cap.                                               |
| Latency targets (700 ms first token) depend on the provider and region.                                              | Medium     | Medium | Measure from day one; stream; small context; pick the provider by measured p95.                                                                                                      |
| E-signature legal standing differs by country.                                                                       | Medium     | High   | Audit trail, hash, consent, email verification; clear "not legal advice" labels; no claims of compliance with any specific law.                                                      |
| Prompt injection from job posts and client comments.                                                                 | High       | Medium | Delimited untrusted input, no model tools that act, schema-validated operations, every change reviewed, tests with hostile text.                                                     |
| Paddle approval for a new merchant can take time.                                                                    | Medium     | Medium | Build in sandbox; plan limits work without Paddle.                                                                                                                                   |
| Moving the real profile and history into a multi-tenant schema could leak private data into the public repo or seed. | Low        | High   | Seed data stays fictional; real data only moves through migrations run against the database, never through files in git.                                                             |
| Gmail `gmail.compose` is a restricted-adjacent scope; Google verification for a public app needs a review.           | High       | Medium | Ship Gmail as optional; copy and Resend cover sending until verification is done.                                                                                                    |

## Infrastructure names kept on purpose

The Render service `snapapply`, its URL, the GitHub repository name, the `snapapply-session` HMAC
label and the bot username `@Snap_Apply_bot` (D32). They can be renamed when the new services
are created in milestone 1.
