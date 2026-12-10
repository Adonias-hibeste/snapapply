# Decisions

Format: date · decision · reason · status (open / accepted / rejected).

## 2026-11-27

- **D1 Profile storage:** keep real profile files out of git and sync them to Supabase with `pnpm profile:sync`; commit templates under `profile.example/`. Reason: writing samples and rates are private, and the deployed bot reads the profile from the database. · accepted
- **D2 Hosting:** Render Starter (always on). Reason: the free tier sleeps after 15 minutes idle (30–60 s cold start) and in-process cron would not fire while asleep. · accepted
- **D3 Plan and draft in one structured call.** Reason: same reasoning order with one fewer round trip (about 3–6 s faster); the plan is still stored. · accepted
- **D4 Node 24 LTS.** Reason: Node 20 reached end of life in April 2026. · accepted
- **D5 Gmail scope `gmail.compose`**, with sending blocked in code and by a test. Reason: Gmail has no drafts-only scope. · accepted
- **D6 Server-side refusal fallback on Sonnet calls.** Reason: a false-positive refusal retries on another model instead of failing the job. · rejected (superseded by D7)

## 2026-11-29

- **D7 OpenRouter instead of a direct model API**, behind the same provider interface. Requests are limited to zero-data-retention hosts that do not train on prompts. Reason: one key, many low-cost models, per-call cost reporting. · accepted
- **D8 `deepseek/deepseek-v4.1-flash` for extraction** (`MODEL_EXTRACT` overrides it). On 16 text and 16 rendered-screenshot posts: 99.6% of fields correct, one critical error, median 4.7 s, p90 15.6 s, about $0.0012 per job. `openai/gpt-6-luna` scored the same at about a quarter of the cost and a lower p90 (6.2 s). · accepted
- **D9 Confirm lookalike characters.** Emails and codes read from screenshots that mix 0/O or 1/l/I are confirmed with the owner whatever confidence the model reports. Reason: every model compared misread them. · accepted
- **D10 Profile read from local files for now.** `/addsample` and `/style rebuild` write to `profile/style.md`; syncing to the database waits until Supabase is connected. Reason: no database yet, and the files are the source of truth either way. · accepted
- **D11 Owner style rules** live under "My rules" in `profile/style.md` and override the learned guide. Reason: a style can be set before any writing samples exist. · accepted
- **D12 Style edits that cannot change meaning are applied in code** (sentence capitals, a capital "I") instead of spending a model round. Contractions are not auto-expanded; they fail the check and the draft is rewritten. · accepted
- **D13 The same model reviews each draft** for unsupported claims, missed instructions and real language errors, on top of the code checks. Reason: one key and low cost; `MODEL_CHECK` can point elsewhere. · accepted
- **D14 Copy button only up to 256 characters** (Telegram limit); longer drafts are tap-to-copy blocks. · accepted
- **D15 Reasoning off for reading posts and drafting, on for the truth check; fastest zero-retention host first.** Reading posts: median 1.4 s against 6.5 s, 97.4% against 98.7% of fields correct. A draft with no rewrite takes about 10 s, with two rewrites 25–45 s. The truth check caught 22/22 planted false claims with reasoning on; later runs show 1/12 false alarms on true statements with reasoning on and 4/12 with it off; it falls back to reasoning off if it runs out of tokens. · accepted
- **D16 Safety nets in code.** Code words in pasted text are also found by pattern; money amounts must come from the profile or the owner; other numbers must appear in the profile, the post or the owner's words; a failed truth check returns the draft with a warning. Reason: fast runs dropped a required code and invented a monthly rate that the model check passed. · accepted
- **D17 Jobs, drafts, statuses, settings and model cost are stored in Supabase**, with an in-memory store when it is not configured and in tests. Screenshots are read and discarded, not stored. · accepted
- **D18 Follow-up scheduler is a 10-minute timer, not node-cron.** It runs once a day from 09:00 local time and records the date, so a day missed while the bot was off is caught on start. One reminder per sent application, again only after a snooze. · accepted
- **D19 Gmail drafts (milestone 6) deferred** by choice; may be added later. The CV is kept in the private bucket under `cv/`. · accepted
- **D20 Render free plan kept awake by an UptimeRobot monitor**, replacing the Starter plan in D2. Reason: no cost; accepted risks are shared free hours and restarts. · accepted
- **D21 The live bot reads the profile from the database**; `profile:push` and `profile:pull` move it, and a push refuses to overwrite edits the bot made. · accepted
- **D22 Published as a portfolio project.** Example and evaluation profiles are made-up people; the owner profile stays private. · accepted
- **D23 The review sees the post, and the draft is a separate message from the notes.** The review could not check statements about the post and flagged correct sentences, which cost both rewrites. A draft alone in one message copies in one tap. · accepted
- **D24 Correct punctuation and a chat-professional tone.** The owner changed the style: correct punctuation and capitals, contractions allowed, friendly but professional. The code checks for contractions, semicolons, exclamation marks and brackets were removed; em dashes, emojis, placeholders and banned phrases are still checked. Requests that are not job posts use the same rules.
- **D25 One status message, edited in place.** The bot sends one message and edits it through each stage (reading, matching, writing, checking), then turns it into the result. If an edit fails it sends a new message instead.
- **D26 Fit score from the draft call.** The draft model returns a fit score and up to three reasons in the same structured answer, so there is no extra model call. It is shown for job applications only.
- **D27 Quality report from the check history.** Failures from each round are grouped into six checks and shown as passed, fixed, failed or not run.
- **D28 Companion app served by the bot's own service.** React, Vite and Tailwind build into `dist/web`, served at `/app` with the API at `/api` (Hono) on the same Render service. No second deployment.
- **D29 Sign-in through Telegram only.** Inside Telegram the Mini App's signed launch data is checked on every request. On the web the Telegram Login Widget is checked the same way. Only `OWNER_TELEGRAM_ID` gets in, then a signed HttpOnly cookie lasts 7 days. The signing key comes from the bot token, so revoking the token ends every session.
- **D30 Demo mode with a fictional persona.** `DEMO=1 pnpm dev:api` serves invented applications for Sam Okello, the same made-up person the evaluations use. Screenshots and the demo video never show real names or messages, and the app shows no demo label so the video looks like everyday use.
- **D31 Six board columns.** Rejected and No reply share a Closed column, so the whole pipeline fits a laptop screen. Dropping a card there asks how it ended.
- **D32 Renamed to Applyvue.** Product name, logo and texts changed. The Render service, its URL, the GitHub repository and the Telegram username keep the old name, since changing them would break the running bot.

## 2026-12-10

- **D33 v1 SaaS build approved.** The owner approved the audit, architecture and roadmap (`docs/AUDIT.md`, `ARCHITECTURE.md`, `ROADMAP.md`) and the recommended decisions, recorded as ADRs 0001 to 0009 in `docs/adr/`. · accepted
- **D34 Sending rule changed** (ADR 0009). App email through Resend only after the user clicks Send, or transactional mail the user set up. Upwork, LinkedIn, Telegram, WhatsApp and Gmail stay draft only. · accepted
- **D35 Free hosting until two paying clients** (ADR 0005), replacing the paid plans in the architecture's first draft. · accepted
- **D36 v1 schema with privileges matching policies.** Composite foreign keys keep child rows in their workspace; users get only the table privileges their policies allow; the bot uses the secret key scoped by the linked chat's workspace. 155 pgTAP checks cover every table. · accepted
- **D37 Sign-in and account security (M1 step 4).** Magic link and Google through Supabase Auth with httpOnly cookies; optional TOTP enforced by the database as well as the app; session list and revoke; Telegram linking with one-use hashed tokens. Non-owner linked chats get no drafting until the cut-over. The web app is left out of the Render build (`pnpm build:web` builds it) so the free 512 MB instance is not at risk. · accepted
- **D38 Web app screens on the v1 schema (M1 step 5).** Tracker (board and list), application detail, follow-ups, stats and settings read the new tables as the signed-in user. Stage changes and snoozing go through `set_application_stage()` and `snooze_followup()`, so the application, its history and its reminders change together. New stages: Viewed, Won and Lost (with a reason: no reply, rejected, withdrew, other) replace Offer, Rejected and No reply. Theme choice is a cookie so the first paint is right. Drafting a follow-up from the web waits for the worker (step 6); the bot still does it. Workspace packages are resolved from source in Next.js through tsconfig `paths`. · accepted
- **D39 Background worker on pg-boss (M1 step 6).** `apps/worker` runs pg-boss in the bot's process during the free hosting phase, with small connection pools (2 + 2). The database decides which reminders are due (`app.due_followups`, including the 9:00 local time rule); the worker only sends them. Marking and sending share one transaction so a reminder is sent once even when jobs repeat. Several overdue reminders for one application become one message. Telegram is passed in by the bot, so the worker has no grammY dependency. A worker that fails to start is logged and does not stop the bot. · accepted
