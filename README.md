# Applyvue

**Proposals that sound like you, backed by your proof.** Applyvue turns a job post into an
application in the freelancer's own voice, built only from work they have really done, then
tracks it, follows up, and closes the deal with a budget, timeline and contract the client can
accept and sign online.

[![CI](https://github.com/Adonias-hibeste/snapapply/actions/workflows/ci.yml/badge.svg)](https://github.com/Adonias-hibeste/snapapply/actions/workflows/ci.yml)

[Architecture](docs/ARCHITECTURE.md) · [Decisions](docs/DECISIONS.md) ·
[Evaluations](docs/EVALS.md) · [Security](SECURITY.md) · [Deploy](docs/DEPLOY.md) ·
[Case study](docs/CASE_STUDY.md)

![The tracker: applications from drafted to won, with fit scores](docs/screenshots/tracker.png)

## What it does

1. **Capture.** Paste a post, a link or screenshots, on the web or in Telegram. A vision model
   reads it into checked fields; emails and codes are copied exactly, and anything unclear is
   asked, never guessed. A fit score compares it with the freelancer's library.
2. **Draft.** An application in the right format for Upwork, LinkedIn, email, chat or a form,
   in the user's voice, using only facts and projects marked Ready. Claims are checked in code
   and by a second model; missing facts are listed privately, never invented.
3. **Edit.** A Tiptap editor with AI edits on a selection (shorter, clearer, warmer), shown as a
   word diff to accept or reject per change, streamed so the first words land in under a second.
4. **Prove.** A proof page with the projects that match, and a notice when the client opens it.
5. **Follow up.** A tracker, reminders by email or Telegram, notifications, and insights on what
   gets replies.
6. **Close.** A deal pack: prices, add-ons, deposit and payment schedule, milestones on a
   timeline, and a contract from a clause library. The client ticks add-ons, comments, accepts
   and signs with an emailed code; the signed PDF is hashed and kept.

It never sends anything on the user's behalf on other platforms. Email from the app goes out
only when the user clicks Send.

| Proposal and fit                                                                   | Deal pack                                                                                |
| ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| ![A drafted application with fit and proof page](docs/screenshots/application.png) | ![A deal pack with prices, add-ons and payment schedule](docs/screenshots/deal-pack.png) |
| **Library**                                                                        | **Stats**                                                                                |
| ![The proof library with facts and projects](docs/screenshots/library.png)         | ![Stats with reply rates by platform](docs/screenshots/stats.png)                        |

Screenshots come from the public demo's made-up freelancer
(`SHOTS=1 npx playwright test --project=readme`).

## Architecture

```mermaid
flowchart LR
    subgraph Users
      B[Browser]
      T[Telegram]
      C[Client on a shared link]
    end
    subgraph Vercel
      W[Next.js web app<br/>server actions, SSE edits]
    end
    subgraph Render
      BOT[grammY bot]
      WK[pg-boss worker<br/>reads, fit, drafts, PDFs,<br/>reminders, exports, demo reset]
    end
    subgraph Supabase
      DB[(Postgres<br/>row-level security,<br/>limits, triggers)]
      AU[Auth<br/>magic link, Google, TOTP]
      ST[(Private storage)]
    end
    B --> W
    C --> W
    T --> BOT
    W --> DB
    W --> AU
    W --> ST
    BOT --> DB
    DB -- notify --> WK
    WK --> DB
    W --> OR[OpenRouter<br/>zero-retention hosts]
    WK --> OR
    W --> RS[Resend]
    WK --> RS
    PD[Paddle] -- signed webhooks --> W
```

- **The database enforces the rules.** Row-level security on every table, two-factor checked in
  Postgres, plan limits and rate limits counted by triggers and functions, and deal flows
  ordered there (only the newest version can be signed; a signed version cannot change).
- **Money is `bigint` cents and basis points** in one pure core package, with a consistency
  checker over 90% coverage.
- **AI behind one provider interface** with a free stand-in, so every flow runs locally and in CI
  without spending money; live runs are opt-in.
- **Monorepo** (pnpm, Turborepo) with import boundaries checked by lint:

| Package           | Holds                                                                   |
| ----------------- | ----------------------------------------------------------------------- |
| `packages/core`   | pure logic: schemas, checks, money, deals, contracts, signing, insights |
| `packages/ai`     | prompts, provider interface, OpenRouter, stand-ins, eval harness        |
| `packages/db`     | Supabase schema (`v1/supabase`), migrations, pgTAP tests, demo data     |
| `packages/editor` | the Tiptap editor and AI diff                                           |
| `packages/ui`     | design tokens and components, with Storybook                            |
| `apps/web`        | Next.js app, public pages, client pages, API routes                     |
| `apps/worker`     | background jobs on pg-boss                                              |
| `apps/bot`        | the Telegram bot; runs the worker in the same process on free hosting   |

## Measured

| What                                      | Result                                            |
| ----------------------------------------- | ------------------------------------------------- |
| Job fields read correctly (made-up posts) | 130/145 live                                      |
| Best project matched first                | 21/22                                             |
| AI edits that pass every check            | 39/40 live, first words p50 837 ms                |
| Deal AI answers applied correctly         | 12/12 live, p50 1.2 s                             |
| Tests                                     | 590+ unit, 593 database, 32 browser               |
| Page budgets (production build)           | server response p95 under 900 ms, JS under 300 KB |

Scores are tracked in [`evals/scores.json`](evals/scores.json); CI runs the free evals on every
push and fails below the floor. Browser tests run axe in light and dark mode and compare
screenshots of every document theme and the signed PDF.

## Security and privacy

Built against OWASP ASVS Level 2 ([SECURITY.md](SECURITY.md)): nonce-based CSP, Origin checks,
rate limits in Postgres, signed and hashed share links, uploads byte-checked with metadata
stripped, secrets only in environment variables, gitleaks and `pnpm audit` in CI, actions pinned
by hash. Users can export everything or delete their account; providers are listed on the
[privacy page](apps/web/app/privacy/page.tsx).

## Run it locally

Needs Node 24, pnpm and Docker (for the local Supabase).

```bash
pnpm install
cp .env.example .env                  # fill in what you need; most of it is optional locally
pnpm db:v1:start                      # local Supabase on ports 54421 to 54424
pnpm dev:v1                           # web app on http://localhost:3100
pnpm dev:worker                       # background jobs, free AI stand-in
```

Set `DEMO_MODE=on` in `apps/web/.env.local` and `.env` to get the demo at `/demo`.

```bash
pnpm test                             # unit tests
pnpm db:v1:test                       # pgTAP: row-level security, limits, flows
pnpm --filter @applyvue/web e2e       # browser tests, axe, screenshots
pnpm lint                             # eslint, import boundaries, typecheck
pnpm eval:v1                          # evals on the free stand-in (--live calls the model)
```

## Limits

- AI drafts are checked, but a model judging a model can miss things: read before sending.
- Contract templates and e-signatures are tools, not legal advice.
- Free hosting for now: the bot's service sleeps when idle and wakes on the next message.

## Author

Adonias Hibeste, full-stack AI developer in Addis Ababa.
[Portfolio](https://adonias-hibeste.vercel.app) ·
[GitHub](https://github.com/Adonias-hibeste) ·
[LinkedIn](https://www.linkedin.com/in/adonias-hibeste/)
